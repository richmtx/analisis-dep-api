import { ConfigService } from '@nestjs/config';
import { DataSource, Repository } from 'typeorm';
import { ApiRawResponse } from '../api-football/entities/api-raw-response.entity';
import { OddsSnapshot } from './entities/odds-snapshot.entity';
import { OddsApiClient, OddsApiEvent } from './odds-api.client';
import { OddsService } from './odds.service';
import {
  ODDS_CUP_SPORT_KEYS,
  ODDS_SPORT_KEYS,
  oddsAliasesFor,
} from './odds.catalog';
import { dropUnchanged, QuoteRef } from './snapshot-dedupe';

const CL = 2;
const EL = 3;
const ECL = 848;
const CL_KEY = ODDS_CUP_SPORT_KEYS[CL];
const NOW = new Date('2027-01-18T12:00:00Z');
const KICKOFF = '2027-01-19T20:00:00Z';

interface Team {
  id: number;
  apiFootballId: number;
  name: string;
}
interface Fx {
  id: number;
  homeTeamId: number;
  awayTeamId: number;
  kickoffAt: Date;
}

// Nombres e ids reales de API-Football.
const INTER: Team = { id: 1, apiFootballId: 505, name: 'Inter' };
const LIVERPOOL: Team = { id: 2, apiFootballId: 40, name: 'Liverpool' };
const BAYERN: Team = { id: 3, apiFootballId: 157, name: 'Bayern München' };
const MAN_UTD: Team = { id: 4, apiFootballId: 33, name: 'Manchester United' };
const SPORTING: Team = { id: 5, apiFootballId: 228, name: 'Sporting CP' };
const BARCA: Team = { id: 6, apiFootballId: 529, name: 'Barcelona' };
const ARSENAL: Team = { id: 7, apiFootballId: 42, name: 'Arsenal' };
const UNKNOWN_CLUB: Team = { id: 8, apiFootballId: 99999, name: 'Kaiser FC' };

function event(
  id: string,
  home: string,
  away: string,
  prices: [number, number, number] = [2.1, 3.4, 3.5],
  lastUpdate = '2027-01-18T10:00:00Z',
): OddsApiEvent {
  return {
    id,
    sport_key: CL_KEY,
    commence_time: KICKOFF,
    home_team: home,
    away_team: away,
    bookmakers: [
      {
        key: 'pinnacle',
        title: 'Pinnacle',
        markets: [
          {
            key: 'h2h',
            last_update: lastUpdate,
            outcomes: [
              { name: home, price: prices[0] },
              { name: 'Draw', price: prices[1] },
              { name: away, price: prices[2] },
            ],
          },
        ],
      },
    ],
  };
}

/**
 * OddsService con The Odds API y MySQL simulados. `upcoming` dice cuántos
 * partidos tiene cada copa en la ventana; `cupTeams`/`cupFixtures` son los de
 * la temporada actual de la copa; `events` lo que devuelve /odds por sport key.
 */
function setup(opts: {
  upcoming: Record<number, number>;
  cupTeams?: Team[];
  cupFixtures?: Fx[];
  events?: Record<string, OddsApiEvent[]>;
}) {
  const store: (Partial<OddsSnapshot> & { capturedAt: Date })[] = [];
  const state = {
    events: opts.events ?? {},
    cupTeams: opts.cupTeams ?? [],
    cupFixtures: opts.cupFixtures ?? [],
  };
  const getOdds = jest.fn((sportKey: string) => {
    const data = state.events[sportKey] ?? [];
    return Promise.resolve({
      data,
      httpStatus: 200,
      quota: { remaining: 400, used: 100, last: data.length ? 1 : 0 },
    });
  });
  const client = {
    getSports: jest.fn().mockResolvedValue({
      data: [],
      httpStatus: 200,
      quota: { remaining: 400, used: 100, last: 0 },
    }),
    getOdds,
    oddsParams: () => ({ regions: 'eu', markets: 'h2h' }),
  } as unknown as OddsApiClient;

  const query = jest.fn((sql: string, params: unknown[] = []) => {
    if (sql.includes('SELECT COUNT(*) AS n')) {
      return Promise.resolve([
        { n: String(opts.upcoming[params[0] as number] ?? 0) },
      ]);
    }
    if (sql.includes('SELECT DISTINCT t.id')) {
      return Promise.resolve(params[0] === CL ? state.cupTeams : []);
    }
    if (sql.includes('SELECT f.id, f.home_team_id')) {
      return Promise.resolve(params[0] === CL ? state.cupFixtures : []);
    }
    if (sql.includes('UPDATE odds_snapshots')) {
      const [fixtureId, eventId] = params as [number, string];
      let affectedRows = 0;
      for (const s of store) {
        if (s.oddsEventId === eventId && s.fixtureId === null) {
          s.fixtureId = fixtureId;
          s.linkWarning = null;
          affectedRows++;
        }
      }
      return Promise.resolve({ affectedRows });
    }
    if (sql.includes('FROM odds_snapshots o')) {
      const ids = new Set(params[0] as string[]);
      const latest = new Map<string, (typeof store)[number]>();
      for (const s of store) {
        if (!ids.has(s.oddsEventId!)) continue;
        const prev = latest.get(s.oddsEventId!);
        if (!prev || prev.capturedAt <= s.capturedAt)
          latest.set(s.oddsEventId!, s);
      }
      return Promise.resolve([...latest.values()]);
    }
    throw new Error(`SQL no simulado: ${sql}`);
  });

  const snapshots = {
    insert: jest.fn((rows: (typeof store)[number][]) => {
      store.push(...rows.map((r) => ({ ...r })));
      return Promise.resolve();
    }),
  } as unknown as Repository<OddsSnapshot>;
  const raw = {
    create: (x: unknown) => x,
    save: jest.fn().mockResolvedValue(undefined),
  } as unknown as Repository<ApiRawResponse>;
  const config = {
    getOrThrow: () => ({
      region: 'eu',
      preferredBookmaker: 'pinnacle',
      matchToleranceHours: 6,
      cupWindowHours: 48,
    }),
  } as unknown as ConfigService;

  const service = new OddsService(
    config,
    client,
    { query } as unknown as DataSource,
    snapshots,
    raw,
  );
  const requested = () => getOdds.mock.calls.map((c) => c[0]);
  return { service, store, state, getOdds, requested, query };
}

beforeEach(() => {
  jest.useFakeTimers({ now: NOW, doNotFake: ['nextTick', 'setImmediate'] });
});
afterEach(() => jest.useRealTimers());

describe('captura de copas europeas: solo con partidos próximos', () => {
  it('no pide ninguna copa si no hay partidos en las próximas 48 h', async () => {
    const { service, requested } = setup({ upcoming: {} });
    const r = await service.capture(30, null);

    const cupKeys = Object.values(ODDS_CUP_SPORT_KEYS);
    expect(requested().filter((k) => cupKeys.includes(k))).toEqual([]);
    // Las seis ligas sí se piden, como siempre.
    expect([...requested()].sort()).toEqual(
      Object.values(ODDS_SPORT_KEYS).sort(),
    );
    const cups = r.leagues.filter((l) => l.cup);
    expect(cups.map((l) => [l.league, l.status, l.credits])).toEqual([
      [CL, 'no_upcoming', 0],
      [EL, 'no_upcoming', 0],
      [ECL, 'no_upcoming', 0],
    ]);
    // Una copa sin jornada no es un problema de la corrida.
    expect(r.status).toBe('success');
    expect(r.error).toBeNull();
  });

  it('pide solo las copas que tienen partidos en la ventana', async () => {
    const { service, requested, query } = setup({ upcoming: { [CL]: 18 } });
    await service.capture(30, null);

    expect(requested()).toContain(CL_KEY);
    expect(requested()).not.toContain(ODDS_CUP_SPORT_KEYS[EL]);
    expect(requested()).not.toContain(ODDS_CUP_SPORT_KEYS[ECL]);
    // La ventana es de 48 h desde el momento de la captura, sin partidos empezados.
    const countCall = query.mock.calls.find(
      ([sql, p]) => String(sql).includes('COUNT(*) AS n') && p?.[0] === CL,
    )!;
    const [, [, statuses, from, to]] = countCall as [string, unknown[]];
    expect(statuses).toEqual(expect.arrayContaining(['NS', 'TBD']));
    expect((from as Date).toISOString()).toBe(NOW.toISOString());
    expect((to as Date).getTime() - (from as Date).getTime()).toBe(
      48 * 3_600_000,
    );
  });

  it('respeta el mínimo de créditos también en las copas', async () => {
    const { service, requested } = setup({ upcoming: { [CL]: 18 } });
    const r = await service.capture(1000, null);
    expect(requested()).toEqual([]);
    expect(r.status).toBe('skipped');
  });
});

describe('ligado de equipos en las copas', () => {
  const fixtures: Fx[] = [
    { id: 101, homeTeamId: 1, awayTeamId: 2, kickoffAt: new Date(KICKOFF) },
    { id: 102, homeTeamId: 4, awayTeamId: 3, kickoffAt: new Date(KICKOFF) },
    { id: 103, homeTeamId: 5, awayTeamId: 6, kickoffAt: new Date(KICKOFF) },
    { id: 104, homeTeamId: 8, awayTeamId: 7, kickoffAt: new Date(KICKOFF) },
  ];
  const teams = [
    INTER,
    LIVERPOOL,
    BAYERN,
    MAN_UTD,
    SPORTING,
    BARCA,
    ARSENAL,
    UNKNOWN_CLUB,
  ];

  it('liga por id de API-Football con las equivalencias de las ligas y de la copa', async () => {
    const { service, store } = setup({
      upcoming: { [CL]: 4 },
      cupTeams: teams,
      cupFixtures: fixtures,
      events: {
        [CL_KEY]: [
          // "Inter Milan" (Serie A) y "Bayern Munich" (Bundesliga): equivalencias de liga.
          event('e1', 'Inter Milan', 'Liverpool'),
          event('e2', 'Manchester United', 'Bayern Munich'),
          // "Sporting Lisbon": equivalencia propia de las copas.
          event('e3', 'Sporting Lisbon', 'Barcelona'),
        ],
      },
    });
    const r = await service.capture(30, 7);
    const cl = r.leagues.find((l) => l.league === CL)!;

    expect(cl.matched).toBe(3);
    expect(cl.savedUnlinked).toBe(0);
    expect(
      store.map((s) => [s.oddsEventId, s.fixtureId, s.linkWarning]),
    ).toEqual([
      ['e1', 101, null],
      ['e2', 102, null],
      ['e3', 103, null],
    ]);
    expect(store[0]).toMatchObject({
      sportKey: CL_KEY,
      oddsHomeTeam: 'Inter Milan',
      oddsAwayTeam: 'Liverpool',
      syncRunId: 7,
    });
  });

  it('guarda sin partido y con aviso un evento con un equipo que no se puede ligar', async () => {
    const { service, store } = setup({
      upcoming: { [CL]: 4 },
      cupTeams: teams,
      cupFixtures: fixtures,
      events: {
        [CL_KEY]: [
          // Equipo de una liga que no tenemos y sin equivalencia: no se adivina,
          // aunque haya un partido a esa hora contra Arsenal.
          event('e4', 'Kaiser Chiefs', 'Arsenal'),
          // Los dos equipos se reconocen pero no hay partido entre ellos.
          event('e5', 'Liverpool', 'Inter Milan'),
        ],
      },
    });
    const r = await service.capture(30, null);
    const cl = r.leagues.find((l) => l.league === CL)!;

    expect(cl.matched).toBe(0);
    expect(cl.saved).toBe(2);
    expect(cl.savedUnlinked).toBe(2);
    expect(cl.unmatchedTeams).toEqual(['Kaiser Chiefs']);
    expect(store.map((s) => s.fixtureId)).toEqual([null, null]);
    expect(store[0].linkWarning).toContain('Kaiser Chiefs');
    expect(store[1].linkWarning).toContain('No hay partido');
    expect(store[0]).toMatchObject({
      oddsHomeTeam: 'Kaiser Chiefs',
      oddsAwayTeam: 'Arsenal',
      homeOdds: 2.1,
    });
    // Un evento sin ligar no hace fallar la corrida.
    expect(r.status).toBe('success');
  });

  it('liga después las capturas sin partido cuando el mismo evento sí empareja', async () => {
    const ctx = setup({
      upcoming: { [CL]: 1 },
      cupTeams: [ARSENAL],
      cupFixtures: [],
      events: { [CL_KEY]: [event('e6', 'Inter Milan', 'Liverpool')] },
    });
    await ctx.service.capture(30, null);
    expect(ctx.store.map((s) => s.fixtureId)).toEqual([null]);

    // El partido ya está guardado: la captura nueva se liga y también la anterior.
    ctx.state.cupTeams = teams;
    ctx.state.cupFixtures = fixtures;
    ctx.state.events[CL_KEY] = [
      event(
        'e6',
        'Inter Milan',
        'Liverpool',
        [2.0, 3.5, 3.6],
        '2027-01-18T11:00:00Z',
      ),
    ];
    jest.setSystemTime(new Date(NOW.getTime() + 3_600_000));
    const r = await ctx.service.capture(30, null);
    const cl = r.leagues.find((l) => l.league === CL)!;

    expect(cl.relinked).toBe(1);
    expect(ctx.store.map((s) => [s.fixtureId, s.linkWarning])).toEqual([
      [101, null],
      [101, null],
    ]);
  });
});

describe('las copas no duplican momios', () => {
  const fixtures: Fx[] = [
    { id: 101, homeTeamId: 1, awayTeamId: 2, kickoffAt: new Date(KICKOFF) },
  ];

  it('una segunda corrida con los mismos momios no guarda nada', async () => {
    const ctx = setup({
      upcoming: { [CL]: 2 },
      cupTeams: [INTER, LIVERPOOL],
      cupFixtures: fixtures,
      events: {
        [CL_KEY]: [
          event('e1', 'Inter Milan', 'Liverpool'),
          event('e9', 'Kaiser Chiefs', 'Orlando Pirates'),
        ],
      },
    });
    const first = await ctx.service.capture(30, null);
    expect(first.leagues.find((l) => l.league === CL)!.saved).toBe(2);

    jest.setSystemTime(new Date(NOW.getTime() + 60_000));
    const second = await ctx.service.capture(30, null);
    const cl = second.leagues.find((l) => l.league === CL)!;

    expect(cl.saved).toBe(0);
    expect(cl.unchanged).toBe(2);
    expect(ctx.store).toHaveLength(2);
  });

  it('sí guarda una captura nueva cuando cambian los momios', async () => {
    const ctx = setup({
      upcoming: { [CL]: 1 },
      cupTeams: [INTER, LIVERPOOL],
      cupFixtures: fixtures,
      events: { [CL_KEY]: [event('e1', 'Inter Milan', 'Liverpool')] },
    });
    await ctx.service.capture(30, null);
    ctx.state.events[CL_KEY] = [
      event(
        'e1',
        'Inter Milan',
        'Liverpool',
        [1.95, 3.5, 3.9],
        '2027-01-19T08:00:00Z',
      ),
    ];
    jest.setSystemTime(new Date(NOW.getTime() + 86_400_000 - 3_600_000));
    const r = await ctx.service.capture(30, null);

    expect(r.leagues.find((l) => l.league === CL)!.saved).toBe(1);
    expect(ctx.store.map((s) => s.homeOdds)).toEqual([2.1, 1.95]);
  });
});

describe('dropUnchanged', () => {
  const q = (over: Partial<QuoteRef> = {}): QuoteRef => ({
    oddsEventId: 'e1',
    bookmaker: 'pinnacle',
    homeOdds: 2,
    drawOdds: 3.4,
    awayOdds: 3.8,
    bookmakerUpdatedAt: new Date('2027-01-18T10:00:00.000Z'),
    ...over,
  });

  it('compara la hora de la casa al segundo (la columna no guarda milisegundos)', () => {
    const prev = new Map([['e1', q()]]);
    const next = q({
      bookmakerUpdatedAt: new Date('2027-01-18T10:00:00.789Z'),
    });
    expect(dropUnchanged([next], prev).unchanged).toHaveLength(1);
  });

  it('cuenta como nueva si cambia la casa, un momio o la hora de actualización', () => {
    const prev = new Map([['e1', q()]]);
    const rows = [
      q({ bookmaker: 'average' }),
      q({ drawOdds: 3.5 }),
      q({ bookmakerUpdatedAt: null }),
    ];
    for (const row of rows) {
      expect(dropUnchanged([row], prev).fresh).toEqual([row]);
    }
  });

  it('un evento repetido dentro de la misma captura se guarda una sola vez', () => {
    const r = dropUnchanged([q(), q()], new Map());
    expect(r.fresh).toHaveLength(1);
    expect(r.unchanged).toHaveLength(1);
  });
});

describe('oddsAliasesFor', () => {
  it('en una copa junta las equivalencias de las cinco ligas europeas y las de la copa', () => {
    const cup = oddsAliasesFor(CL);
    expect(cup['Bayern Munich']).toBe(157);
    expect(cup['Inter Milan']).toBe(505);
    expect(cup['Tottenham Hotspur']).toBe(47);
    expect(cup['Sporting Lisbon']).toBe(228);
    // Liga MX no juega en Europa.
    expect(cup['América']).toBeUndefined();
  });

  it('en una liga usa solo sus equivalencias', () => {
    expect(oddsAliasesFor(39)['Sporting Lisbon']).toBeUndefined();
    expect(oddsAliasesFor(39)['Tottenham Hotspur']).toBe(47);
  });
});
