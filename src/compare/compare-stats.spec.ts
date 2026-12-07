import {
  MEASURES,
  type StoredStats,
  type TeamMatchRow,
  better,
  cardsOf,
  compareStats,
  leagueAverages,
  rowsForFixture,
  teamStats,
} from './compare-stats';

const S = (o: Partial<StoredStats> = {}): StoredStats => ({
  shotsTotal: 10,
  shotsOnGoal: 4,
  corners: 5,
  yellowCards: 2,
  redCards: 0,
  fouls: 12,
  possession: 50,
  expectedGoals: 1.2,
  ...o,
});

const A = 1;
const B = 2;
const C = 3;

let nextId = 1;
function fx(
  day: number,
  home: number,
  away: number,
  goals: [number, number],
  homeStats: StoredStats | null,
  awayStats: StoredStats | null,
) {
  return rowsForFixture({
    fixtureId: nextId++,
    kickoffAt: new Date(Date.UTC(2026, 7, day, 18)),
    homeTeamId: home,
    awayTeamId: away,
    homeGoals: goals[0],
    awayGoals: goals[1],
    homeStats,
    awayStats,
  });
}

/**
 * Temporada de prueba del equipo A (del más antiguo al más reciente):
 *  d1  A 2–0 C (local)     A: 14 tiros, 6 a puerta, 7 córners, 1 am + 1 roja, xG 1.8; C xG 0.4
 *  d8  B 1–1 A (visitante) A: 8 tiros, 3 a puerta, 3 córners, 3 am + 0, xG 0.9; B xG 1.1
 *  d15 A 0–1 B (local)     sin estadísticas
 *  d22 C 2–3 A (visitante) A: 12 tiros, 5 a puerta, 4 córners, 2 am, sin xG, rojas null
 *  d29 A 1–0 B (local)     A: 16 tiros, 7 a puerta, 9 córners, 0 am + 0, xG 2.1; B xG 0.6
 */
function season(): TeamMatchRow[] {
  nextId = 1;
  return [
    ...fx(
      1,
      A,
      C,
      [2, 0],
      S({
        shotsTotal: 14,
        shotsOnGoal: 6,
        corners: 7,
        yellowCards: 1,
        redCards: 1,
        fouls: 10,
        possession: 60,
        expectedGoals: 1.8,
      }),
      S({ expectedGoals: 0.4 }),
    ),
    ...fx(
      8,
      B,
      A,
      [1, 1],
      S({ expectedGoals: 1.1 }),
      S({
        shotsTotal: 8,
        shotsOnGoal: 3,
        corners: 3,
        yellowCards: 3,
        redCards: 0,
        fouls: 15,
        possession: 45,
        expectedGoals: 0.9,
      }),
    ),
    ...fx(15, A, B, [0, 1], null, null),
    ...fx(
      22,
      C,
      A,
      [2, 3],
      S({ expectedGoals: null }),
      S({
        shotsTotal: 12,
        shotsOnGoal: 5,
        corners: 4,
        yellowCards: 2,
        redCards: null,
        fouls: 11,
        possession: 52,
        expectedGoals: null,
      }),
    ),
    ...fx(
      29,
      A,
      B,
      [1, 0],
      S({
        shotsTotal: 16,
        shotsOnGoal: 7,
        corners: 9,
        yellowCards: 0,
        redCards: 0,
        fouls: 9,
        possession: 58,
        expectedGoals: 2.1,
      }),
      S({ expectedGoals: 0.6 }),
    ),
  ];
}

describe('tarjetas', () => {
  it('cuenta amarillas + rojas', () => {
    expect(cardsOf(S({ yellowCards: 3, redCards: 1 }))).toBe(4);
    expect(cardsOf(S({ yellowCards: 0, redCards: 2 }))).toBe(2);
  });

  it('sin una de las dos, el partido no cuenta', () => {
    expect(cardsOf(S({ redCards: null }))).toBeNull();
    expect(cardsOf(null)).toBeNull();
  });

  it('el promedio de tarjetas usa amarillas + rojas', () => {
    const t = teamStats(A, season(), 'season');
    // d1: 1+1, d8: 3+0, d29: 0+0 (d22 no tiene rojas; d15 no tiene estadísticas)
    expect(t.total.measures.cards).toMatchObject({
      average: 5 / 3,
      matches: 3,
    });
  });
});

describe('promedios de un equipo (cálculo manual)', () => {
  const t = teamStats(A, season(), 'season');

  it('total de la temporada', () => {
    expect(t.total).toMatchObject({
      matches: 5,
      withStats: 4,
      withoutStats: 1,
    });
    const m = t.total.measures;
    expect(m.goalsFor).toEqual(
      expect.objectContaining({ average: (2 + 1 + 0 + 3 + 1) / 5, matches: 5 }),
    );
    expect(m.goalsAgainst.average).toBeCloseTo((0 + 1 + 1 + 2 + 0) / 5, 12);
    expect(m.shots).toMatchObject({
      average: (14 + 8 + 12 + 16) / 4,
      matches: 4,
    });
    expect(m.shotsOnTarget.average).toBe((6 + 3 + 5 + 7) / 4);
    expect(m.corners.average).toBe((7 + 3 + 4 + 9) / 4);
    expect(m.fouls.average).toBe((10 + 15 + 11 + 9) / 4);
    expect(m.possession.average).toBe((60 + 45 + 52 + 58) / 4);
    // xG: d22 no lo trae
    expect(m.xgFor.matches).toBe(3);
    expect(m.xgFor.average).toBeCloseTo((1.8 + 0.9 + 2.1) / 3, 12);
    // xG en contra = el del rival: d1 0.4, d8 1.1, d29 0.6 (d22 el rival no trae)
    expect(m.xgAgainst.average).toBeCloseTo((0.4 + 1.1 + 0.6) / 3, 12);
  });

  it('como local y como visitante', () => {
    expect(t.home).toMatchObject({ matches: 3, withStats: 2, withoutStats: 1 });
    expect(t.home.measures.goalsFor.average).toBe((2 + 0 + 1) / 3);
    expect(t.home.measures.shots.average).toBe((14 + 16) / 2);
    expect(t.away).toMatchObject({ matches: 2, withStats: 2, withoutStats: 0 });
    expect(t.away.measures.goalsFor.average).toBe((1 + 3) / 2);
    expect(t.away.measures.goalsAgainst.average).toBe((1 + 2) / 2);
  });

  it('promedio de la liga en la temporada para cada medida', () => {
    const rows = season();
    const league = leagueAverages(rows);
    // 5 partidos, 10 filas: goles 2+0+1+1+0+1+2+3+1+0 = 11
    expect(league.total.goalsFor).toBeCloseTo(11 / 10, 12);
    expect(league.total.goalsAgainst).toBeCloseTo(11 / 10, 12);
    // locales: 2+1+0+2+1 = 6 en 5 partidos
    expect(league.home.goalsFor).toBeCloseTo(6 / 5, 12);
    expect(league.away.goalsFor).toBeCloseTo(5 / 5, 12);
    expect(t.total.measures.goalsFor.leagueAverage).toBeCloseTo(11 / 10, 12);
    expect(t.home.measures.goalsFor.leagueAverage).toBeCloseTo(6 / 5, 12);
    for (const { key } of MEASURES) {
      expect(t.total.measures[key]).toHaveProperty('leagueAverage');
    }
  });
});

describe('filtro last', () => {
  it('last=5 y last=10 toman los partidos más recientes', () => {
    const rows = season();
    const t5 = teamStats(A, rows, '5');
    expect(t5.total.matches).toBe(5);
    const t10 = teamStats(A, rows, '10');
    expect(t10.total.matches).toBe(5); // solo hay 5

    // Con 12 partidos más antiguos de A, last=5 debe quedarse con los 5 de arriba.
    nextId = 100;
    const older = Array.from({ length: 12 }, (_, i) =>
      rowsForFixture({
        fixtureId: 100 + i,
        kickoffAt: new Date(Date.UTC(2026, 6, 1 + i, 18)),
        homeTeamId: A,
        awayTeamId: C,
        homeGoals: 9,
        awayGoals: 9,
        homeStats: S({ shotsTotal: 30 }),
        awayStats: S(),
      }),
    ).flat();
    const all = [...older, ...rows];
    const last5 = teamStats(A, all, '5');
    expect(last5.total.matches).toBe(5);
    expect(last5.total.measures.goalsFor.average).toBe(7 / 5);
    expect(last5.total.measures.shots.average).toBe((14 + 8 + 12 + 16) / 4);

    const last10 = teamStats(A, all, '10');
    expect(last10.total.matches).toBe(10);
    expect(last10.total.measures.goalsFor.average).toBe((7 + 5 * 9) / 10);

    const full = teamStats(A, all, 'season');
    expect(full.total.matches).toBe(17);

    // home: los últimos 5 como local (3 recientes + 2 de los antiguos)
    expect(last5.home.matches).toBe(5);
    expect(last5.home.measures.goalsFor.average).toBe((2 + 0 + 1 + 9 + 9) / 5);
    expect(last5.away.matches).toBe(2);
  });

  it('el promedio de la liga no depende de last', () => {
    const rows = season();
    expect(teamStats(A, rows, '5').total.measures.shots.leagueAverage).toBe(
      teamStats(A, rows, 'season').total.measures.shots.leagueAverage,
    );
  });
});

describe('quién está mejor', () => {
  it('mayor o menor es mejor según la medida; las neutrales no se marcan', () => {
    expect(better('higher', 2, 1)).toBe('teamA');
    expect(better('lower', 2, 1)).toBe('teamB');
    expect(better('higher', 1, 1)).toBe('equal');
    expect(better('neutral', 5, 1)).toBeNull();
    expect(better('higher', null, 1)).toBeNull();
  });

  it('compara cada medida y lado', () => {
    const rows = season();
    const c = compareStats(
      teamStats(A, rows, 'season'),
      teamStats(B, rows, 'season'),
    );
    expect(c.total.goalsFor).toBe('teamA');
    expect(c.total.cards).toBeNull();
    expect(c.total.fouls).toBeNull();
    expect(c.total.possession).toBeNull();
    const directions = Object.fromEntries(
      MEASURES.map((m) => [m.key, m.direction]),
    );
    expect(directions).toEqual({
      goalsFor: 'higher',
      goalsAgainst: 'lower',
      xgFor: 'higher',
      xgAgainst: 'lower',
      shots: 'higher',
      shotsOnTarget: 'higher',
      corners: 'higher',
      cards: 'neutral',
      fouls: 'neutral',
      possession: 'neutral',
    });
  });
});
