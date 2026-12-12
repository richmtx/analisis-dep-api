import { HttpService } from '@nestjs/axios';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  AxiosError,
  type AxiosResponse,
  type InternalAxiosRequestConfig,
} from 'axios';
import type { Server } from 'http';
import { of, throwError } from 'rxjs';
import request from 'supertest';
import { FixtureResultEvents } from '../football/fixture-result';
import { ModelServiceClient } from '../predictions/model-service.client';
import { ScenarioCache } from './scenarios.cache';
import { ScenariosController } from './scenarios.controller';
import { ScenariosData } from './scenarios.data';
import { ScenariosService } from './scenarios.service';

/** Valor de la respuesta JSON en una ruta como "rounds.0.fixtures.0". */
function at(res: { body: unknown }, path: string): unknown {
  return path
    .split('.')
    .reduce<unknown>(
      (v, k) => (v as Record<string, unknown> | undefined)?.[k],
      res.body,
    );
}

const team = (id: number, apiFootballId: number, name: string) => ({
  id,
  apiFootballId,
  name,
  logo: `https://media.api-sports.io/football/teams/${apiFootballId}.png`,
});
const ARSENAL = team(25, 42, 'Arsenal');
const BOURNEMOUTH = team(30, 35, 'Bournemouth');
const CITY = team(36, 50, 'Manchester City');
const TEAMS = [ARSENAL, BOURNEMOUTH, CITY];

const fixture = (over: Record<string, unknown>) => ({
  id: 900,
  apiFootballId: 1557507,
  seasonId: 5,
  round: 'Regular Season - 15',
  kickoffAt: new Date('2026-12-13T14:00:00Z'),
  statusShort: 'NS',
  homeGoals: null,
  awayGoals: null,
  homeTeam: ARSENAL,
  awayTeam: BOURNEMOUTH,
  ...over,
});
const ARS_BOU = fixture({});
// 03:00 UTC del 20 → 21:00 del 19 en México.
const CITY_ARS = fixture({
  id: 901,
  apiFootballId: 1557600,
  round: 'Regular Season - 16',
  kickoffAt: new Date('2026-12-20T03:00:00Z'),
  homeTeam: CITY,
  awayTeam: ARSENAL,
});
const PLAYED = fixture({
  id: 800,
  apiFootballId: 1557400,
  statusShort: 'FT',
  homeGoals: 2,
  awayGoals: 1,
});

/** Lo justo de GET /simulation del servicio de modelos. */
const BASE = {
  league: {
    api_football_id: 39,
    ratings_date: '2026-12-12',
    cutoff_rule: 'Ratings fijos…',
  },
  method: { simulations: 10000 },
  zones: { items: [{ key: 'champion', positions: [1] }] },
  teams: [{ team_id: 42, db_id: 25, name: 'Arsenal', title: 0.75 }],
  pending_fixtures: [
    {
      fixture_id: 1557507,
      kickoff_at: '2026-12-13T14:00:00Z',
      home_team: { team_id: 42, name: 'Arsenal' },
      away_team: { team_id: 35, name: 'Bournemouth' },
    },
  ],
  validation: { available: true },
  definitions: { simulation: { title: 'Simulación' } },
};

const SCENARIO = {
  ...BASE,
  scenario: {
    fixed_results: [
      {
        fixture_id: 1557507,
        home_team: { team_id: 42, name: 'Arsenal' },
        away_team: { team_id: 35, name: 'Bournemouth' },
        type: 'score',
        home_goals: 0,
        away_goals: 2,
      },
    ],
  },
  teams: [
    {
      team_id: 42,
      db_id: 25,
      name: 'Arsenal',
      title: 0.66,
      delta_vs_base: { title_pp: -8.85 },
    },
  ],
};

function axiosError(
  method: string,
  url: string,
  status?: number,
  detail?: unknown,
): AxiosError {
  const config = { method, url } as InternalAxiosRequestConfig;
  return new AxiosError(
    status
      ? `Request failed with status code ${status}`
      : 'connect ECONNREFUSED 127.0.0.1:8000',
    status ? 'ERR_BAD_REQUEST' : 'ECONNREFUSED',
    config,
    null,
    status
      ? ({
          status,
          data: { detail },
          config,
          headers: {},
          statusText: '',
        } as AxiosResponse)
      : undefined,
  );
}

const LIGA_MX_409 = () =>
  throwError(() =>
    axiosError('get', '/simulation', 409, {
      code: 'league_disabled',
      message: 'No disponible: se habilitará en el Clausura 2027.',
    }),
  );

describe('ScenariosController', () => {
  let app: INestApplication;
  let server: Server;
  let events: FixtureResultEvents;
  const http = { get: jest.fn(), post: jest.fn() };
  const data = {
    currentSeason: jest.fn(),
    pendingFixtures: jest.fn(),
    fixturesByIds: jest.fn(),
    seasonTeams: jest.fn(),
    teamsByApiIds: jest.fn(),
    fixtureIdsByApiIds: jest.fn(),
    forecasts: jest.fn(),
  };

  beforeEach(async () => {
    jest.resetAllMocks();
    http.get.mockImplementation(() => of({ data: BASE }));
    http.post.mockImplementation((url: string) =>
      of({ data: url === '/simulation' ? SCENARIO : {} }),
    );
    data.currentSeason.mockResolvedValue({
      id: 5,
      year: 2026,
      label: '2026/27',
    });
    data.pendingFixtures.mockResolvedValue([CITY_ARS, ARS_BOU]);
    data.fixturesByIds.mockImplementation((ids: number[]) =>
      Promise.resolve(
        [ARS_BOU, CITY_ARS, PLAYED].filter((f) => ids.includes(f.id)),
      ),
    );
    data.seasonTeams.mockResolvedValue(TEAMS);
    data.teamsByApiIds.mockImplementation((ids: number[]) =>
      Promise.resolve(
        [...TEAMS, team(99, 541, 'Real Madrid')].filter((t) =>
          ids.includes(t.apiFootballId),
        ),
      ),
    );
    data.fixtureIdsByApiIds.mockImplementation((ids: number[]) =>
      Promise.resolve(
        [ARS_BOU, CITY_ARS]
          .filter((f) => ids.includes(f.apiFootballId))
          .map(({ id, apiFootballId }) => ({ id, apiFootballId })),
      ),
    );
    data.forecasts.mockResolvedValue([
      {
        fixtureId: 900,
        modelVersion: 'eu39-v1',
        computedAt: new Date('2026-12-12T10:00:00Z'),
        response: { dixon_coles: { home: 0.6, draw: 0.22, away: 0.18 } },
      },
    ]);

    const moduleRef = await Test.createTestingModule({
      controllers: [ScenariosController],
      providers: [
        ScenariosService,
        ScenarioCache,
        FixtureResultEvents,
        ModelServiceClient,
        { provide: HttpService, useValue: http },
        { provide: ScenariosData, useValue: data },
      ],
    }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalPipes(
      new ValidationPipe({
        transform: true,
        whitelist: true,
        forbidNonWhitelisted: true,
      }),
    );
    await app.init();
    server = app.getHttpServer() as Server;
    events = app.get(FixtureResultEvents);
  });

  afterEach(() => app.close());

  describe('GET /api/scenarios/simulation', () => {
    it('devuelve la simulación con nombres, escudos y meta', async () => {
      const res = await request(server)
        .get('/api/scenarios/simulation?league=39')
        .expect(200);
      expect(http.get).toHaveBeenCalledWith(
        '/simulation',
        expect.objectContaining({ params: { league: 39 } }),
      );
      expect(at(res, 'meta')).toMatchObject({
        league: { id: 39, name: 'Premier League' },
        cutoffDate: '2026-12-12',
        simulations: 10000,
        fromCache: false,
        fixedResults: 0,
      });
      expect(at(res, 'teams.0')).toMatchObject({
        team_id: 42,
        db_id: 25,
        name: 'Arsenal',
        logo: ARSENAL.logo,
        title: 0.75,
      });
      expect(at(res, 'pending_fixtures.0')).toMatchObject({
        db_id: 900,
        kickoff_local: '2026-12-13T08:00:00-06:00',
        away_team: { team_id: 35, logo: BOURNEMOUTH.logo },
      });
      expect(at(res, 'zones')).toEqual(BASE.zones);
      expect(at(res, 'validation')).toEqual(BASE.validation);
      expect(at(res, 'definitions')).toEqual(BASE.definitions);
    });

    it('la segunda vez sale de la caché', async () => {
      await request(server).get('/api/scenarios/simulation?league=39');
      const res = await request(server)
        .get('/api/scenarios/simulation?league=39')
        .expect(200);
      expect(at(res, 'meta.fromCache')).toBe(true);
      expect(http.get).toHaveBeenCalledTimes(1);
    });

    it('un resultado nuevo guardado de la liga invalida la caché', async () => {
      await request(server).get('/api/scenarios/simulation?league=39');
      await request(server)
        .post('/api/scenarios/simulation')
        .send({
          league: 39,
          fixedResults: [{ fixtureId: 900, homeGoals: 0, awayGoals: 2 }],
        });

      events.resultSaved(140); // otra liga: no cambia nada
      let res = await request(server).get(
        '/api/scenarios/simulation?league=39',
      );
      expect(at(res, 'meta.fromCache')).toBe(true);

      events.resultSaved(39); // lo que emite la ingesta al guardar un resultado
      res = await request(server).get('/api/scenarios/simulation?league=39');
      expect(at(res, 'meta.fromCache')).toBe(false);
      expect(http.get).toHaveBeenCalledTimes(2);

      res = await request(server)
        .post('/api/scenarios/simulation')
        .send({
          league: 39,
          fixedResults: [{ fixtureId: 900, homeGoals: 0, awayGoals: 2 }],
        });
      expect(at(res, 'meta.fromCache')).toBe(false);
      expect(http.post).toHaveBeenCalledTimes(2);
    });

    it('Liga MX: 409 con el mensaje del servicio', async () => {
      http.get.mockImplementation(LIGA_MX_409);
      const res = await request(server)
        .get('/api/scenarios/simulation?league=262')
        .expect(409);
      expect(res.body).toEqual({
        statusCode: 409,
        error: 'Conflict',
        code: 'league_disabled',
        message: 'No disponible: se habilitará en el Clausura 2027.',
      });
    });

    it('servicio de modelos caído: 503 con el motivo', async () => {
      http.get.mockImplementation(() =>
        throwError(() => axiosError('get', '/simulation')),
      );
      const res = await request(server)
        .get('/api/scenarios/simulation?league=39')
        .expect(503);
      expect(at(res, 'code')).toBe('model_service_unavailable');
      expect(at(res, 'message')).toBe(
        'El servicio de modelos no está disponible: GET /simulation sin respuesta (ECONNREFUSED)',
      );
    });

    it('servicio de modelos con error 503 propio: 503 con su motivo', async () => {
      http.get.mockImplementation(() =>
        throwError(() =>
          axiosError('get', '/simulation', 503, {
            code: 'unavailable',
            message: 'No se pudo leer MySQL o simular: OperationalError',
          }),
        ),
      );
      const res = await request(server)
        .get('/api/scenarios/simulation?league=39')
        .expect(503);
      expect(at(res, 'message')).toMatch(
        /HTTP 503: No se pudo leer MySQL o simular: OperationalError$/,
      );
    });

    it('liga inválida: 400 con un mensaje', async () => {
      const res = await request(server)
        .get('/api/scenarios/simulation?league=7')
        .expect(400);
      expect(at(res, 'message')).toMatch(/^La liga 7 no está soportada/);
      await request(server).get('/api/scenarios/simulation').expect(400);
    });
  });

  describe('GET /api/scenarios/fixtures', () => {
    it('pendientes por jornada, en hora de México, con la probabilidad de la bitácora', async () => {
      const res = await request(server)
        .get('/api/scenarios/fixtures?league=39')
        .expect(200);
      expect(res.body).toMatchObject({
        league: { id: 39, name: 'Premier League' },
        season: { year: 2026, label: '2026/27' },
        timezone: 'America/Mexico_City',
        total: 2,
        withForecast: 1,
      });
      expect(
        (at(res, 'rounds') as { label: string }[]).map((r) => r.label),
      ).toEqual(['Jornada 15', 'Jornada 16']);
      const first = at(res, 'rounds.0.fixtures.0');
      expect(first).toMatchObject({
        id: 900,
        kickoffAt: '2026-12-13T14:00:00.000Z',
        kickoffLocal: '2026-12-13T08:00:00-06:00',
        date: '2026-12-13',
        time: '08:00',
        status: { code: 'NS', state: 'scheduled' },
        home: {
          id: 25,
          apiFootballId: 42,
          name: 'Arsenal',
          logo: ARSENAL.logo,
        },
        away: { apiFootballId: 35, name: 'Bournemouth' },
        model: { home: 0.6, draw: 0.22, away: 0.18, modelVersion: 'eu39-v1' },
      });
      // 03:00 UTC del 20 de diciembre es el 19 a las 21:00 en México.
      expect(at(res, 'rounds.1.fixtures.0')).toMatchObject({
        id: 901,
        date: '2026-12-19',
        time: '21:00',
        kickoffLocal: '2026-12-19T21:00:00-06:00',
        model: null,
      });
    });

    it('sin temporada actual: 404', async () => {
      data.currentSeason.mockResolvedValue(null);
      const res = await request(server)
        .get('/api/scenarios/fixtures?league=39')
        .expect(404);
      expect(at(res, 'message')).toBe(
        'No hay temporada actual cargada de Premier League.',
      );
    });
  });

  describe('POST /api/scenarios/simulation', () => {
    it('manda ids de API-Football al servicio y enriquece la respuesta con la diferencia contra la base', async () => {
      const res = await request(server)
        .post('/api/scenarios/simulation')
        .send({
          league: 39,
          fixedResults: [{ fixtureId: 900, homeGoals: 0, awayGoals: 2 }],
        })
        .expect(200);
      expect(http.post).toHaveBeenCalledWith(
        '/simulation',
        {
          league: 39,
          fixed_results: [
            { fixture_id: 1557507, home_goals: 0, away_goals: 2 },
          ],
        },
        expect.anything(),
      );
      expect(at(res, 'meta')).toMatchObject({
        fixedResults: 1,
        fromCache: false,
      });
      expect(at(res, 'teams.0')).toMatchObject({
        logo: ARSENAL.logo,
        delta_vs_base: { title_pp: -8.85 },
      });
      expect(at(res, 'scenario.fixed_results.0')).toMatchObject({
        db_id: 900,
        home_team: { name: 'Arsenal', logo: ARSENAL.logo },
      });
    });

    it('el mismo escenario en otro orden sale de la caché', async () => {
      const a = { fixtureId: 900, result: 'home' };
      const b = { fixtureId: 901, result: 'draw' };
      await request(server)
        .post('/api/scenarios/simulation')
        .send({ league: 39, fixedResults: [a, b] });
      const res = await request(server)
        .post('/api/scenarios/simulation')
        .send({ league: 39, fixedResults: [b, a] })
        .expect(200);
      expect(at(res, 'meta.fromCache')).toBe(true);
      expect(http.post).toHaveBeenCalledTimes(1);
    });

    it('validaciones: 400 con un mensaje en español, sin llamar al servicio', async () => {
      const cases: [unknown, RegExp][] = [
        [
          { league: 39, fixedResults: [{ fixtureId: 800, result: 'home' }] },
          /ya se jugó \(2-1\)/,
        ],
        [
          { league: 39, fixedResults: [{ fixtureId: 12345, result: 'home' }] },
          /El partido 12345 no existe/,
        ],
        [
          {
            league: 39,
            fixedResults: [
              { fixtureId: 900, result: 'home' },
              { fixtureId: 900, result: 'away' },
            ],
          },
          /está repetido/,
        ],
        [
          {
            league: 39,
            fixedResults: [
              { fixtureId: 900, result: 'home', homeGoals: 1, awayGoals: 0 },
            ],
          },
          /no los dos/,
        ],
        [
          {
            league: 39,
            fixedResults: Array.from({ length: 11 }, (_, i) => ({
              fixtureId: i + 1,
              result: 'home',
            })),
          },
          /hasta 10 resultados/,
        ],
      ];
      for (const [body, message] of cases) {
        const res = await request(server)
          .post('/api/scenarios/simulation')
          .send(body as object)
          .expect(400);
        expect(typeof at(res, 'message')).toBe('string');
        expect(at(res, 'message')).toMatch(message);
      }
      expect(http.post).not.toHaveBeenCalled();
    });

    it('un partido de otra liga: 400', async () => {
      data.currentSeason.mockResolvedValue({
        id: 7,
        year: 2026,
        label: '2026/27',
      });
      const res = await request(server)
        .post('/api/scenarios/simulation')
        .send({
          league: 140,
          fixedResults: [{ fixtureId: 900, result: 'home' }],
        })
        .expect(400);
      expect(at(res, 'message')).toBe(
        'Arsenal vs Bournemouth (partido 900) no es de la temporada actual de La Liga.',
      );
    });

    it('Liga MX: 409 con el mensaje del servicio', async () => {
      http.post.mockImplementation(LIGA_MX_409);
      const res = await request(server)
        .post('/api/scenarios/simulation')
        .send({
          league: 262,
          fixedResults: [{ fixtureId: 900, result: 'home' }],
        })
        .expect(409);
      expect(at(res, 'message')).toBe(
        'No disponible: se habilitará en el Clausura 2027.',
      );
    });

    it('servicio caído: 503', async () => {
      http.post.mockImplementation(() =>
        throwError(() => axiosError('post', '/simulation')),
      );
      await request(server)
        .post('/api/scenarios/simulation')
        .send({
          league: 39,
          fixedResults: [{ fixtureId: 900, result: 'home' }],
        })
        .expect(503);
    });
  });

  describe('POST /api/scenarios/hypothetical', () => {
    const body = {
      league: 39,
      homeTeamId: 42,
      awayTeamId: 50,
      venue: 'neutral',
    };

    it('devuelve la respuesta del servicio con nombres y escudos', async () => {
      http.post.mockImplementation(() =>
        of({
          data: {
            venue: 'neutral',
            home_team: { team_id: 42, db_id: 25, name: 'Arsenal' },
            away_team: { team_id: 50, db_id: 36, name: 'Manchester City' },
            dixon_coles: { home: 0.4, draw: 0.3, away: 0.3 },
          },
        }),
      );
      const res = await request(server)
        .post('/api/scenarios/hypothetical')
        .send(body)
        .expect(200);
      expect(http.post).toHaveBeenCalledWith(
        '/hypothetical',
        { league: 39, home_team_id: 42, away_team_id: 50, venue: 'neutral' },
        expect.anything(),
      );
      expect(at(res, 'home_team')).toMatchObject({
        name: 'Arsenal',
        logo: ARSENAL.logo,
      });
      expect(at(res, 'away_team')).toMatchObject({
        name: 'Manchester City',
        logo: CITY.logo,
      });
      expect(at(res, 'dixon_coles')).toEqual({
        home: 0.4,
        draw: 0.3,
        away: 0.3,
      });
    });

    it('validaciones: equipos distintos, de la temporada y venue válido', async () => {
      const cases: [object, string][] = [
        [{ ...body, awayTeamId: 42 }, 'Elige dos equipos distintos.'],
        [
          { ...body, awayTeamId: 541 },
          'Real Madrid (541) no juega la temporada actual de Premier League.',
        ],
        [
          { ...body, venue: 'away' },
          'venue debe ser «home» (el primero juega de local) o «neutral» (cancha neutral).',
        ],
      ];
      for (const [b, message] of cases) {
        const res = await request(server)
          .post('/api/scenarios/hypothetical')
          .send(b)
          .expect(400);
        expect(at(res, 'message')).toBe(message);
      }
      expect(http.post).not.toHaveBeenCalled();
    });

    it('Liga MX: 409', async () => {
      http.post.mockImplementation(LIGA_MX_409);
      const res = await request(server)
        .post('/api/scenarios/hypothetical')
        .send({ ...body, league: 262 })
        .expect(409);
      expect(at(res, 'code')).toBe('league_disabled');
    });

    it('servicio caído: 503', async () => {
      http.post.mockImplementation(() =>
        throwError(() => axiosError('post', '/hypothetical')),
      );
      const res = await request(server)
        .post('/api/scenarios/hypothetical')
        .send(body)
        .expect(503);
      expect(at(res, 'message')).toMatch(/POST \/hypothetical sin respuesta/);
    });
  });
});
