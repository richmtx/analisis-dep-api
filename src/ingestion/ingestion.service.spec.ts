import { FindOperator } from 'typeorm';
import type { ApiFootballService } from '../api-football/api-football.service';
import { Fixture } from '../football/entities/fixture.entity';
import { FixtureResultEvents } from '../football/fixture-result';
import { IngestionService } from './ingestion.service';

type Row = Record<string, unknown>;

/** Repositorio en memoria con lo que usa la ingesta. */
function memoryRepo(rows: Row[]) {
  let nextId = rows.length + 1;
  const matches = (row: Row, where: Row) =>
    Object.entries(where).every(([k, v]) => {
      if (v instanceof FindOperator) {
        if (v.type === 'in') return (v.value as unknown[]).includes(row[k]);
        if (v.type === 'isNull') return row[k] == null;
        throw new Error(`operador no simulado: ${v.type}`);
      }
      return row[k] === v;
    });
  return {
    rows,
    findBy: (where: Row) =>
      Promise.resolve(rows.filter((r) => matches(r, where))),
    findOneBy: (where: Row) =>
      Promise.resolve(rows.find((r) => matches(r, where)) ?? null),
    create: () => ({}) as Row,
    merge: (target: Row, data: Row) => Object.assign(target, data),
    save: (entity: Row | Row[]) => {
      const list = Array.isArray(entity) ? entity : [entity];
      for (const e of list) {
        if (e.id === undefined) {
          e.id = nextId++;
          rows.push(e);
        }
      }
      return Promise.resolve(entity);
    },
  };
}

const LEAGUE_ITEM = {
  league: { id: 39, name: 'Premier League', type: 'League', logo: null },
  country: { name: 'England' },
  seasons: [
    { year: 2026, start: '2026-08-15', end: '2027-05-23', current: true },
  ],
};

function item(status: string, home: number | null, away: number | null) {
  return {
    fixture: {
      id: 1557507,
      date: '2026-12-13T14:00:00+00:00',
      status: { short: status },
      venue: { id: 1, name: 'Emirates Stadium', city: 'London' },
      referee: null,
    },
    league: {
      id: 39,
      season: 2026,
      round: 'Regular Season - 15',
      name: 'Premier League',
    },
    teams: {
      home: { id: 42, name: 'Arsenal', logo: null },
      away: { id: 35, name: 'Bournemouth', logo: null },
    },
    goals: { home, away },
    score: {
      halftime: { home: null, away: null },
      fulltime: { home, away },
      extratime: { home: null, away: null },
      penalty: { home: null, away: null },
    },
  };
}

function setup(apiItem: ReturnType<typeof item>) {
  const fixtures = memoryRepo([
    {
      id: 1,
      apiFootballId: 1557507,
      statusShort: 'NS',
      homeGoals: null,
      awayGoals: null,
    },
  ]);
  const repos = new Map<unknown, ReturnType<typeof memoryRepo>>([
    [Fixture, fixtures],
  ]);
  const manager = {
    getRepository: (entity: unknown) => {
      if (!repos.has(entity)) repos.set(entity, memoryRepo([]));
      return repos.get(entity)!;
    },
  };
  const dataSource = {
    transaction: (cb: (m: typeof manager) => Promise<unknown>) => cb(manager),
  };
  const api = {
    getLeague: () =>
      Promise.resolve({ data: { response: [LEAGUE_ITEM] }, fromCache: false }),
    getFixtures: () =>
      Promise.resolve({ data: { response: [apiItem] }, fromCache: false }),
  } as unknown as ApiFootballService;
  const events = new FixtureResultEvents();
  const seen: number[] = [];
  events.onResultSaved((l) => seen.push(l));
  const service = new IngestionService(api, dataSource as never, events);
  return { service, seen, fixtures };
}

describe('IngestionService: aviso de resultado nuevo', () => {
  it('avisa de la liga cuando un partido pendiente queda terminado', async () => {
    const { service, seen, fixtures } = setup(item('FT', 0, 2));
    const summary = await service.ingestFixtures(39, 2026, true);
    expect(summary.fixtures).toEqual({ created: 0, updated: 1, newResults: 1 });
    expect(fixtures.rows[0]).toMatchObject({
      statusShort: 'FT',
      homeGoals: 0,
      awayGoals: 2,
    });
    expect(seen).toEqual([39]);
  });

  it('no avisa si el partido sigue pendiente', async () => {
    const { service, seen } = setup(item('NS', null, null));
    const summary = await service.ingestFixtures(39, 2026, true);
    expect(summary.fixtures.newResults).toBe(0);
    expect(seen).toEqual([]);
  });
});
