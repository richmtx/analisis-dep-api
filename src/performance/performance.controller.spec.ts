import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Server } from 'http';
import request from 'supertest';
import { JournalService } from '../journal/journal.service';
import type { JournalEntry } from '../journal/journal.types';
import {
  ModelServiceClient,
  ModelServiceUnavailableError,
} from '../predictions/model-service.client';
import { PerformanceController } from './performance.controller';
import { PerformanceService } from './performance.service';
import type { PerformanceResponse } from './performance.types';

/** Entrada mínima de la bitácora con lo que usa /api/performance. */
function entry(
  leagueId: number,
  kickoffAt: string,
  over: Partial<JournalEntry> = {},
): JournalEntry {
  return {
    league: { id: leagueId, name: String(leagueId) },
    kickoffAt,
    forecastAt: new Date(Date.parse(kickoffAt) - 86_400_000).toISOString(),
    model: { home: 0.5, draw: 0.3, away: 0.2 },
    market: {
      home: 0.4,
      draw: 0.3,
      away: 0.3,
      source: null,
      snapshotId: 1,
      capturedAfterForecast: true,
    },
    result: 'home',
    metricsGroup: 'finished',
    ...over,
  } as unknown as JournalEntry;
}

const ENTRIES = [
  entry(262, '2026-11-22T02:00:00Z'),
  entry(262, '2026-11-29T02:00:00Z', { result: 'away' }),
  entry(262, '2026-11-30T02:00:00Z', { market: null }),
  entry(39, '2026-11-29T15:00:00Z', { result: 'draw' }),
  entry(39, '2026-12-20T15:00:00Z', {
    result: null,
    metricsGroup: 'pending',
  }),
];

/** Lo justo de GET /performance del servicio de modelos para probar el filtro. */
const HISTORICAL = {
  schema_version: 1,
  ligas: [
    { api_football_id: 262, liga: 'Liga MX' },
    { api_football_id: 39, liga: 'Premier League' },
  ],
  uno_x_dos: {
    ligas: { '262': { liga: 'Liga MX' }, '39': { liga: 'Premier League' } },
    todas_las_ligas: { liga: 'Todas' },
  },
  desacuerdo: {
    grupos: [],
    periodos: {
      '2025': {
        ligas: { '262': { partidos: 1 }, '39': { partidos: 2 } },
        total: { partidos: 3 },
      },
    },
  },
  mercados_nuevos: {
    aprobados: 2,
    combinaciones: 3,
    mercados: [
      {
        id: 'corners_total',
        ligas: { '262': { aprobado: true }, '39': { aprobado: true } },
      },
      { id: 'cards_total', ligas: { '39': { aprobado: false } } },
    ],
  },
  verificacion: {
    coinciden: 2,
    total: 2,
    detalle: [
      { liga: 'Liga MX', coincide: true },
      { liga: 'Premier League', coincide: true },
    ],
  },
  definiciones: { log_loss: { titulo: 'Log loss', texto: '…' } },
};

describe('GET /api/performance', () => {
  let app: INestApplication;
  let getPerformance: jest.Mock;
  let entries: jest.Mock;
  const server = () => app.getHttpServer() as Server;

  async function start() {
    const mod = await Test.createTestingModule({
      controllers: [PerformanceController],
      providers: [
        PerformanceService,
        { provide: ModelServiceClient, useValue: { getPerformance } },
        { provide: JournalService, useValue: { entries } },
      ],
    }).compile();
    app = mod.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalPipes(
      new ValidationPipe({
        transform: true,
        whitelist: true,
        forbidNonWhitelisted: true,
      }),
    );
    await app.init();
  }

  beforeEach(() => {
    // Como la consulta real: filtra por liga en la base de datos.
    entries = jest.fn(({ league }: { league?: number }) =>
      Promise.resolve(
        ENTRIES.filter((e) => league === undefined || e.league.id === league),
      ),
    );
  });

  afterEach(async () => {
    await app?.close();
  });

  it('responde con historical: null y el motivo si el servicio de modelos está caído', async () => {
    getPerformance = jest
      .fn()
      .mockRejectedValue(
        new ModelServiceUnavailableError(
          'GET /performance sin respuesta (ECONNREFUSED)',
        ),
      );
    await start();
    const res = await request(server()).get('/api/performance').expect(200);
    const body = res.body as PerformanceResponse;
    expect(body.historical).toBeNull();
    expect(body.historicalStatus.available).toBe(false);
    expect(body.historicalStatus.reason).toContain('ECONNREFUSED');
    // live sigue funcionando
    expect(body.live.graded).toBe(4);
    expect(body.live.withMarket).toBe(3);
    expect(body.live.withoutMarket).toBe(1);
    expect(body.live.pending).toBe(1);
    expect(body.live.lowSample).toBe(true);
    expect(body.live.total.model.matches).toBe(3);
    expect(
      body.live.disagreement.groups.reduce((a, g) => a + g.matches, 0),
    ).toBe(3);
    expect(body.live.marketsSummary.url).toBe('/api/journal/markets/summary');
  });

  it('guarda el histórico en caché y conserva la copia si después falla', async () => {
    getPerformance = jest.fn().mockResolvedValue(HISTORICAL);
    await start();
    const svc = app.get(PerformanceService);
    await svc.refreshHistorical();
    await request(server()).get('/api/performance').expect(200);
    await request(server()).get('/api/performance').expect(200);
    // Una vez al arrancar y la del refresco explícito; las peticiones usan la caché.
    expect(getPerformance.mock.calls.length).toBeLessThanOrEqual(2);

    getPerformance.mockRejectedValue(new Error('timeout'));
    await svc.refreshHistorical();
    const res = await request(server()).get('/api/performance').expect(200);
    const body = res.body as PerformanceResponse;
    expect(body.historical).not.toBeNull();
    expect(body.historicalStatus.stale).toBe(true);
    expect(body.historicalStatus.reason).toContain('timeout');
  });

  it('?league filtra las dos secciones', async () => {
    getPerformance = jest.fn().mockResolvedValue(HISTORICAL);
    await start();
    const res = await request(server())
      .get('/api/performance?league=262')
      .expect(200);
    const body = res.body as PerformanceResponse;
    const h = body.historical as typeof HISTORICAL;

    expect(body.filters.league).toBe(262);
    expect(h.ligas).toEqual([{ api_football_id: 262, liga: 'Liga MX' }]);
    expect(Object.keys(h.uno_x_dos.ligas)).toEqual(['262']);
    expect(h.uno_x_dos).not.toHaveProperty('todas_las_ligas');
    expect(Object.keys(h.desacuerdo.periodos['2025'].ligas)).toEqual(['262']);
    expect(h.desacuerdo.periodos['2025']).not.toHaveProperty('total');
    expect(h.mercados_nuevos.mercados.map((m) => m.id)).toEqual([
      'corners_total',
    ]);
    expect(h.mercados_nuevos).toMatchObject({ aprobados: 1, combinaciones: 1 });
    expect(h.verificacion).toMatchObject({ coinciden: 1, total: 1 });
    expect(h.definiciones).toEqual(HISTORICAL.definiciones);

    expect(entries).toHaveBeenCalledWith({ league: 262 });
    expect(body.live.leagues.map((l) => l.league.id)).toEqual([262]);
    expect(body.live.graded).toBe(3);
    expect(body.live.withoutMarket).toBe(1);
    expect(body.live.marketsSummary.url).toBe(
      '/api/journal/markets/summary?league=262',
    );
  });

  it('sin league trae todas las ligas en ambas secciones', async () => {
    getPerformance = jest.fn().mockResolvedValue(HISTORICAL);
    await start();
    const res = await request(server()).get('/api/performance').expect(200);
    const body = res.body as PerformanceResponse;
    expect(body.historical).toEqual(HISTORICAL);
    expect(body.live.leagues).toHaveLength(6);
    expect(body.live.leagues.find((l) => l.league.id === 39)?.graded).toBe(1);
  });

  it('rechaza una liga no soportada', async () => {
    getPerformance = jest.fn().mockResolvedValue(HISTORICAL);
    await start();
    await request(server()).get('/api/performance?league=999').expect(400);
  });
});
