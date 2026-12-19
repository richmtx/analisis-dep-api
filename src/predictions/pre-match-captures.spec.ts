import { readFileSync } from 'fs';
import { join } from 'path';
import type { Repository } from 'typeorm';
import type { FixtureTeamStats } from '../enrichment/entities/fixture-team-stats.entity';
import type { Fixture } from '../football/entities/fixture.entity';
import { JournalMarketsService } from '../journal/journal-markets.service';
import type { OddsService } from '../odds/odds.service';
import type { Competition } from '../football/entities/competition.entity';
import type { PreMatchMarketPrediction } from './entities/pre-match-market-prediction.entity';
import type { PreMatchPrediction } from './entities/pre-match-prediction.entity';
import type { Prediction } from './entities/prediction.entity';
import type { MarketJournalService } from './market-journal.service';
import type { ModelServiceClient } from './model-service.client';
import type { ModelPrediction } from './model-service.types';
import {
  latestPreMatchCaptures,
  latestPreMatchSql,
  samePreMatchCapture,
  shouldCapturePreMatch,
} from './pre-match-captures';
import { PredictionsService } from './predictions.service';

const v3 = JSON.parse(
  readFileSync(
    join(__dirname, 'markets', '__fixtures__', 'prediction-v3.json'),
    'utf8',
  ),
) as ModelPrediction;

const KICKOFF = new Date('2026-12-20T17:00:00Z');
const FIRST = new Date('2026-12-18T10:00:00Z');
const LATER = new Date('2026-12-19T10:00:00Z');
const AFTER_KICKOFF = new Date('2026-12-20T17:05:00Z');

/** La predicción v3 con otro 1X2. */
function withProbs(home: number, draw: number, away: number): ModelPrediction {
  return {
    ...v3,
    dixon_coles: { ...v3.dixon_coles, home, draw, away },
  };
}

const state = (p: ModelPrediction, computedAt: Date) => ({
  computedAt,
  modelVersion: p.model_version,
  home: p.dixon_coles.home,
  draw: p.dixon_coles.draw,
  away: p.dixon_coles.away,
});

describe('samePreMatchCapture / shouldCapturePreMatch', () => {
  it('sin captura previa, guarda', () => {
    expect(shouldCapturePreMatch(undefined, state(v3, FIRST))).toBe(true);
  });

  it('no duplica una captura igual (mismas probabilidades y versión)', () => {
    expect(shouldCapturePreMatch(state(v3, FIRST), state(v3, LATER))).toBe(
      false,
    );
    // Ruido de punto flotante no cuenta como cambio.
    const noise = withProbs(
      v3.dixon_coles.home + 1e-12,
      v3.dixon_coles.draw,
      v3.dixon_coles.away - 1e-12,
    );
    expect(shouldCapturePreMatch(state(v3, FIRST), state(noise, LATER))).toBe(
      false,
    );
  });

  it('guarda si cambian las probabilidades o el model_version', () => {
    const moved = withProbs(0.3, 0.3, 0.4);
    expect(shouldCapturePreMatch(state(v3, FIRST), state(moved, LATER))).toBe(
      true,
    );
    const otherVersion = { ...state(v3, LATER), modelVersion: 'otra' };
    expect(shouldCapturePreMatch(state(v3, FIRST), otherVersion)).toBe(true);
    expect(samePreMatchCapture(state(v3, FIRST), otherVersion)).toBe(false);
  });

  it('no guarda una predicción igual o anterior en el tiempo a la última captura', () => {
    const moved = withProbs(0.3, 0.3, 0.4);
    expect(shouldCapturePreMatch(state(v3, LATER), state(moved, FIRST))).toBe(
      false,
    );
    expect(shouldCapturePreMatch(state(v3, LATER), state(moved, LATER))).toBe(
      false,
    );
  });
});

describe('latestPreMatchCaptures: cuenta la última antes del inicio', () => {
  const row = (id: number, fixtureId: number, computedAt: Date) => ({
    id,
    fixtureId,
    computedAt,
    kickoffAt: KICKOFF,
  });

  it('toma la última antes del inicio, no una posterior', () => {
    const rows = [row(1, 7, FIRST), row(2, 7, AFTER_KICKOFF), row(3, 7, LATER)];
    expect(latestPreMatchCaptures(rows).map((r) => r.id)).toEqual([3]);
  });

  it('una captura en el instante del inicio no cuenta', () => {
    expect(latestPreMatchCaptures([row(1, 7, KICKOFF)])).toEqual([]);
  });

  it('partidos con una sola captura (la primera) quedan igual', () => {
    const rows = [row(1, 7, FIRST), row(2, 8, LATER)];
    expect(latestPreMatchCaptures(rows)).toEqual(rows);
  });

  it('usa la hora de inicio que se le da (la vigente del partido)', () => {
    // El inicio se adelantó: la captura LATER ya quedó después.
    const moved = new Date('2026-12-19T09:00:00Z');
    const rows = [
      { ...row(1, 7, FIRST), kickoffAt: moved },
      { ...row(2, 7, LATER), kickoffAt: moved },
    ];
    expect(latestPreMatchCaptures(rows).map((r) => r.id)).toEqual([1]);
  });

  it('la condición SQL filtra por la última captura antes del inicio', () => {
    const sql = latestPreMatchSql('p', 'f').replace(/\s+/g, ' ');
    expect(sql).toContain('p.computed_at < f.kickoff_at');
    expect(sql).toContain('MAX(pl.computed_at)');
    expect(sql).toContain('pl.computed_at < f.kickoff_at');
  });
});

describe('PredictionsService.capturePreMatch', () => {
  function setup(latestRows: unknown[] = []) {
    const inserted: Partial<PreMatchPrediction>[][] = [];
    const calls: string[] = [];
    const qb = {
      insert: () => (calls.push('insert'), qb),
      values: (v: Partial<PreMatchPrediction>[]) => (inserted.push(v), qb),
      orIgnore: () => (calls.push('orIgnore'), qb),
      orUpdate: () => (calls.push('orUpdate'), qb),
      updateEntity: () => qb,
      execute: () =>
        Promise.resolve({
          raw: { affectedRows: inserted.flat().length },
        }),
    };
    const writes = {
      update: jest.fn(),
      save: jest.fn(),
      upsert: jest.fn(),
      delete: jest.fn(),
      remove: jest.fn(),
    };
    const query = jest.fn().mockResolvedValue(latestRows);
    const preMatch = {
      createQueryBuilder: () => qb,
      manager: { query },
      ...writes,
    } as unknown as Repository<PreMatchPrediction>;
    const latestBefore = jest
      .fn()
      .mockResolvedValue(new Map([[1, { id: 55 }]]));
    const service = new PredictionsService(
      {} as ModelServiceClient,
      {} as Repository<Prediction>,
      preMatch,
      {} as Repository<Competition>,
      {} as Repository<Fixture>,
      { latestBefore } as unknown as OddsService,
      {} as MarketJournalService,
    );
    return { service, inserted, calls, writes, query, latestBefore };
  }
  const fixture = (statusShort = 'NS') => ({
    id: 1,
    statusShort,
    kickoffAt: KICKOFF,
  });
  const now = new Date('2026-12-19T12:00:00Z');
  /** Última captura guardada, como la devuelve la consulta. */
  const savedRow = (p: ModelPrediction, at: Date) => ({
    fixtureId: 1,
    computedAt: at,
    modelVersion: p.model_version,
    home: p.dixon_coles.home,
    draw: p.dixon_coles.draw,
    away: p.dixon_coles.away,
  });

  it('sin capturas, guarda la primera con INSERT IGNORE y su captura de cuotas', async () => {
    const { service, inserted, calls, latestBefore } = setup();
    const n = await service.capturePreMatch(
      [{ fixture: fixture(), prediction: v3, computedAt: FIRST }],
      now,
    );
    expect(n).toBe(1);
    expect(inserted.flat()).toEqual([
      expect.objectContaining({
        fixtureId: 1,
        computedAt: FIRST,
        kickoffAt: KICKOFF,
        modelVersion: v3.model_version,
        oddsSnapshotId: 55,
      }),
    ]);
    expect(latestBefore).toHaveBeenCalledWith(
      [{ id: 1, kickoffAt: KICKOFF }],
      FIRST,
    );
    expect(calls).toContain('orIgnore');
    expect(calls).not.toContain('orUpdate');
  });

  it('no duplica: con la misma predicción ya guardada no inserta nada', async () => {
    const { service, inserted, calls } = setup([savedRow(v3, FIRST)]);
    // Reutilizada (mismo computedAt) o recalculada con el mismo resultado.
    for (const at of [FIRST, LATER]) {
      const n = await service.capturePreMatch(
        [{ fixture: fixture(), prediction: v3, computedAt: at }],
        now,
      );
      expect(n).toBe(0);
    }
    expect(inserted).toEqual([]);
    expect(calls).not.toContain('insert');
  });

  it('si cambió, agrega una captura nueva y nunca modifica ni borra la guardada', async () => {
    const { service, inserted, writes } = setup([savedRow(v3, FIRST)]);
    const moved = withProbs(0.25, 0.3, 0.45);
    const n = await service.capturePreMatch(
      [{ fixture: fixture(), prediction: moved, computedAt: LATER }],
      now,
    );
    expect(n).toBe(1);
    expect(inserted.flat()).toHaveLength(1);
    expect(inserted.flat()[0]).toMatchObject({
      fixtureId: 1,
      computedAt: LATER,
      response: moved,
    });
    for (const w of Object.values(writes)) expect(w).not.toHaveBeenCalled();
  });

  it('no captura partidos empezados, terminados o predicciones posteriores al inicio', async () => {
    const { service, inserted, query } = setup();
    const after = new Date('2026-12-20T18:00:00Z');
    await service.capturePreMatch(
      [
        { fixture: fixture('1H'), prediction: v3, computedAt: FIRST },
        { fixture: fixture('FT'), prediction: v3, computedAt: FIRST },
        // El reloj ya pasó el inicio aunque el estado siga NS.
        { fixture: fixture(), prediction: v3, computedAt: FIRST },
      ],
      after,
    );
    expect(inserted).toEqual([]);
    expect(query).not.toHaveBeenCalled();
  });
});

describe('JournalMarketsService.marketViewsFor: fila match_result', () => {
  const finished = {
    id: 1,
    statusShort: 'FT',
    kickoffAt: KICKOFF,
    homeTeamId: 10,
    awayTeamId: 20,
    fulltimeHome: 0,
    fulltimeAway: 2,
    halftimeHome: 0,
    halftimeAway: 1,
    detailsFetchedAt: null,
    seasonId: 1,
  } as unknown as Fixture;

  function service(rows: Partial<PreMatchPrediction>[]) {
    const preMatch = {
      find: jest.fn().mockResolvedValue(rows),
    } as unknown as Repository<PreMatchPrediction>;
    const teamStats = {
      find: jest.fn().mockResolvedValue([]),
    } as unknown as Repository<FixtureTeamStats>;
    return new JournalMarketsService(
      {} as never,
      {} as Repository<Fixture>,
      {} as Repository<PreMatchMarketPrediction>,
      preMatch,
      teamStats,
    );
  }
  const capture = (id: number, p: ModelPrediction, computedAt: Date) => ({
    id,
    fixtureId: 1,
    modelVersion: p.model_version,
    response: p,
    computedAt,
    kickoffAt: KICKOFF,
  });

  async function matchResult(rows: Partial<PreMatchPrediction>[]) {
    const views = await service(rows).marketViewsFor([finished], [], true);
    return views.get(1)?.find((v) => v.market === 'match_result');
  }

  it('califica la última captura antes del inicio, no la primera ni una posterior', async () => {
    const early = withProbs(0.6, 0.25, 0.15); // favorito local: falla
    const late = withProbs(0.2, 0.25, 0.55); // favorito visitante: acierta
    const live = withProbs(0.05, 0.05, 0.9); // después del inicio: no cuenta
    const v = await matchResult([
      capture(1, early, FIRST),
      capture(2, live, AFTER_KICKOFF),
      capture(3, late, LATER),
    ]);
    expect(v?.capturedAt).toBe(LATER.toISOString());
    expect(v?.earlierCaptures).toBe(1);
    expect(v?.favoriteSide).toBe('away');
    expect(v?.favoriteHit).toBe(true);
    expect(v?.sides.find((s) => s.side === 'away')?.probability).toBe(0.55);
  });

  it('con una sola captura (la primera) queda igual que antes', async () => {
    const only = withProbs(0.6, 0.25, 0.15);
    const v = await matchResult([capture(1, only, FIRST)]);
    expect(v?.capturedAt).toBe(FIRST.toISOString());
    expect(v?.earlierCaptures).toBe(0);
    expect(v?.favoriteSide).toBe('home');
    expect(v?.favoriteHit).toBe(false);
  });
});
