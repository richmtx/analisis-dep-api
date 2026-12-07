import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Server } from 'http';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { AnalysisService } from '../board/analysis.service';
import type { Season } from '../football/entities/season.entity';
import type { Team } from '../football/entities/team.entity';
import {
  ModelServiceClient,
  ModelServiceUnavailableError,
} from '../predictions/model-service.client';
import { rowsForFixture } from './compare-stats';
import { CompareController } from './compare.controller';
import { CompareService } from './compare.service';
import type { CompareResponse } from './compare.types';
import { ModelRatingsCache } from './model-ratings.cache';

const team = (id: number, apiFootballId: number, name: string) =>
  ({ id, apiFootballId, name, logo: null }) as Team;

const CRUZ_AZUL = team(13, 2295, 'Cruz Azul');
const AMERICA = team(5, 2287, 'América');
const PUMAS = team(9, 2286, 'U.N.A.M. - Pumas');

/** Lo que context() lee de la base para Liga MX 2026. */
const CONTEXT = {
  league: { id: 262, name: 'Liga MX' },
  season: { id: 50, year: 2026, competitionId: 1 } as Season,
  label: 'Apertura 2026',
  teams: new Map([CRUZ_AZUL, AMERICA, PUMAS].map((t) => [t.apiFootballId, t])),
  standings: {
    fetchedAt: new Date('2026-12-06T12:00:00Z'),
    groups: [
      {
        name: 'Liga MX: Apertura',
        rows: [CRUZ_AZUL, AMERICA, PUMAS].map((t, i) => ({
          rank: i + 1,
          teamApiId: t.apiFootballId,
          teamName: t.name,
          points: 30 - i * 3,
          goalsDiff: 10 - i * 4,
          form: 'WWDLW',
          description: null,
          all: {
            played: 17,
            win: 9 - i,
            draw: 3,
            lose: 5 + i,
            goalsFor: 30,
            goalsAgainst: 20 + i * 4,
          },
          home: {
            played: 9,
            win: 5,
            draw: 2,
            lose: 2,
            goalsFor: 18,
            goalsAgainst: 8,
          },
          away: {
            played: 8,
            win: 4,
            draw: 1,
            lose: 3,
            goalsFor: 12,
            goalsAgainst: 12,
          },
        })),
      },
    ],
  },
  latestRound: 'Apertura - 17',
};

const LEAGUE_ROWS = [
  ...rowsForFixture({
    fixtureId: 1,
    kickoffAt: new Date('2026-08-01T02:00:00Z'),
    homeTeamId: CRUZ_AZUL.id,
    awayTeamId: AMERICA.id,
    homeGoals: 2,
    awayGoals: 1,
    homeStats: {
      shotsTotal: 15,
      shotsOnGoal: 6,
      corners: 7,
      yellowCards: 2,
      redCards: 1,
      fouls: 11,
      possession: 55,
      expectedGoals: 1.9,
    },
    awayStats: {
      shotsTotal: 9,
      shotsOnGoal: 3,
      corners: 4,
      yellowCards: 3,
      redCards: 0,
      fouls: 14,
      possession: 45,
      expectedGoals: 0.8,
    },
  }),
];

const RATINGS = {
  league: {
    api_football_id: 262,
    name: 'Liga MX',
    home_advantage: { elo_points: 20 },
  },
  n_teams: 18,
  teams: [
    { team_id: 2295, name: 'Cruz Azul', elo: 1630 },
    { team_id: 2287, name: 'América', elo: 1600 },
  ],
  definitions: { elo: { title: 'Elo', text: '…' } },
};
const HISTORY = {
  league: { frequency: 'cada 7 días' },
  teams: [
    { team_id: 2295, points: [{ date: '2026-07-16', elo: 1618 }] },
    { team_id: 2287, points: [{ date: '2026-07-16', elo: 1590 }] },
  ],
};

describe('GET /api/compare', () => {
  let app: INestApplication;
  let client: { getRatings: jest.Mock; getRatingsHistory: jest.Mock };
  const server = () => app.getHttpServer() as Server;

  async function start() {
    const mod = await Test.createTestingModule({
      controllers: [CompareController],
      providers: [
        CompareService,
        ModelRatingsCache,
        { provide: ModelServiceClient, useValue: client },
        {
          provide: AnalysisService,
          useValue: {
            headToHeadFor: jest.fn().mockResolvedValue({
              matches: [
                {
                  fixtureId: '1',
                  date: '2026-08-01T02:00:00.000Z',
                  competition: { id: 262, name: 'Liga MX' },
                  home: { id: 13, name: 'Cruz Azul' },
                  away: { id: 5, name: 'América' },
                  score: { home: 2, away: 1 },
                  penalties: null,
                  winnerTeamId: 13,
                },
              ],
              summary: {
                matches: 1,
                homeTeamWins: 1,
                awayTeamWins: 0,
                draws: 0,
              },
            }),
          },
        },
        {
          provide: DataSource,
          useValue: {
            getRepository: () => ({
              findOneBy: jest.fn().mockResolvedValue(null),
            }),
          },
        },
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
    const svc = app.get(CompareService);
    // La base de datos se sustituye por los datos de arriba.
    jest.spyOn(svc as never, 'context').mockResolvedValue(CONTEXT as never);
    jest.spyOn(svc, 'leagueRows').mockResolvedValue(LEAGUE_ROWS);
    jest.spyOn(svc as never, 'form').mockResolvedValue({
      league: [],
      allCompetitions: null,
      allCompetitionsReason: 'sin descargar',
    } as never);
    await app.init();
  }

  beforeEach(() => {
    client = {
      getRatings: jest.fn().mockResolvedValue(RATINGS),
      getRatingsHistory: jest.fn().mockResolvedValue(HISTORY),
    };
  });

  afterEach(async () => {
    await app?.close();
  });

  const URL = '/api/compare?league=262&teamA=2295&teamB=2287';

  it('responde con model: null y el motivo si el servicio de modelos está caído', async () => {
    const down = new ModelServiceUnavailableError(
      'GET /ratings sin respuesta (ECONNREFUSED)',
    );
    client.getRatings.mockRejectedValue(down);
    client.getRatingsHistory.mockRejectedValue(down);
    await start();
    const body = (await request(server()).get(URL).expect(200))
      .body as CompareResponse;
    expect(body.teamA.model).toBeNull();
    expect(body.teamB.model).toBeNull();
    expect(body.modelLeague).toBeNull();
    expect(body.modelStatus.available).toBe(false);
    expect(body.modelStatus.reason).toContain('ECONNREFUSED');
    // el resto funciona igual
    expect(body.teamA.stats.total.measures.goalsFor.average).toBe(2);
    expect(body.teamA.stats.total.measures.cards.average).toBe(3); // 2 amarillas + 1 roja
    expect(body.teamB.stats.total.measures.cards.average).toBe(3);
    expect(body.comparison.total.goalsFor).toBe('teamA');
    expect(body.comparison.total.cards).toBeNull();
    expect(body.teamA.standing).toMatchObject({
      rank: 1,
      points: 30,
      played: 17,
    });
    expect(body.headToHead.summary).toEqual({
      matches: 1,
      teamAWins: 1,
      teamBWins: 0,
      draws: 0,
      goals: { teamA: 2, teamB: 1 },
    });
  });

  it('con el servicio arriba trae ratings, historia y datos de la liga, en caché por día', async () => {
    await start();
    const body = (await request(server()).get(URL).expect(200))
      .body as CompareResponse;
    expect(body.teamA.model?.rating).toMatchObject({
      team_id: 2295,
      elo: 1630,
    });
    expect(body.teamB.model?.history).toEqual([
      { date: '2026-07-16', elo: 1590 },
    ]);
    expect(body.modelLeague).toMatchObject({
      nTeams: 18,
      league: { home_advantage: { elo_points: 20 } },
      definitions: RATINGS.definitions,
    });
    await request(server()).get(`${URL}&last=5`).expect(200);
    // mismo par al revés: misma llave de la historia
    await request(server())
      .get('/api/compare?league=262&teamA=2287&teamB=2295')
      .expect(200);
    expect(client.getRatings).toHaveBeenCalledTimes(1);
    expect(client.getRatingsHistory).toHaveBeenCalledTimes(1);
    expect(client.getRatingsHistory).toHaveBeenCalledWith(262, [2287, 2295]);
  });

  it('el filtro last llega al cálculo y vuelve en filters', async () => {
    await start();
    const body = (await request(server()).get(`${URL}&last=10`).expect(200))
      .body as CompareResponse;
    expect(body.filters.last).toBe('10');
    const def = (await request(server()).get(URL).expect(200))
      .body as CompareResponse;
    expect(def.filters.last).toBe('season');
  });

  describe('validaciones (400)', () => {
    beforeEach(start);

    const msg = (res: request.Response) => JSON.stringify(res.body);

    it('liga no soportada', async () => {
      const res = await request(server())
        .get('/api/compare?league=999&teamA=2295&teamB=2287')
        .expect(400);
      expect(msg(res)).toContain('league solo admite ligas soportadas');
      await request(server()).get('/api/compare/teams?league=999').expect(400);
      await request(server()).get('/api/compare/teams').expect(400);
    });

    it('el mismo equipo dos veces', async () => {
      const res = await request(server())
        .get('/api/compare?league=262&teamA=2295&teamB=2295')
        .expect(400);
      expect(msg(res)).toContain('equipos distintos');
    });

    it('un equipo que no es de la temporada actual de la liga', async () => {
      const res = await request(server())
        .get('/api/compare?league=262&teamA=2295&teamB=50')
        .expect(400);
      expect(msg(res)).toContain('50');
      expect(msg(res)).toContain('Apertura 2026');
      const both = await request(server())
        .get('/api/compare?league=262&teamA=40&teamB=50')
        .expect(400);
      expect(msg(both)).toContain('Los equipos 40, 50');
    });

    it('faltan equipos o last no válido', async () => {
      const res = await request(server())
        .get('/api/compare?league=262&teamA=2295')
        .expect(400);
      expect(msg(res)).toContain('teamB es obligatorio');
      const bad = await request(server()).get(`${URL}&last=7`).expect(400);
      expect(msg(bad)).toContain('last debe ser uno de: 5, 10, season');
    });
  });
});
