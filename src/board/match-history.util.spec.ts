import {
  HistoryMatch,
  averageStats,
  buildAllCompetitionsForm,
  buildHeadToHead,
} from './match-history.util';

const AME = { id: 1, name: 'Club America' };
const MTY = { id: 2, name: 'Monterrey' };
const TOL = { id: 3, name: 'Toluca' };
const SEA = { id: 4, name: 'Seattle Sounders' };
const LIGA = { id: 262, name: 'Liga MX' };
const CCC = { id: 16, name: 'CONCACAF Champions Cup' };
const LCUP = { id: 772, name: 'Leagues Cup' };

let nextId = 100;
const match = (
  date: string,
  home: { id: number; name: string },
  away: { id: number; name: string },
  hg: number | null,
  ag: number | null,
  competition = LIGA,
  status = 'FT',
  pens: [number, number] | null = null,
): HistoryMatch => ({
  fixtureId: nextId++,
  kickoffAt: new Date(date),
  statusShort: status,
  competition,
  home,
  away,
  homeGoals: hg,
  awayGoals: ag,
  penaltyHome: pens?.[0] ?? null,
  penaltyAway: pens?.[1] ?? null,
});

const BEFORE = new Date('2026-11-29T03:00:00Z');

describe('buildAllCompetitionsForm', () => {
  const matches = [
    match('2026-11-23T01:00:00Z', AME, TOL, 2, 1), // G de local
    match('2026-11-19T02:00:00Z', SEA, AME, 1, 1, LCUP, 'PEN', [3, 4]), // E (penales)
    match('2026-11-10T02:00:00Z', MTY, AME, 3, 0, CCC), // P de visitante
    match('2026-11-30T01:00:00Z', AME, MTY, 1, 0), // después del partido: fuera
    match('2026-11-25T01:00:00Z', AME, MTY, null, null, LIGA, 'NS'), // sin jugar: fuera
    match('2026-11-05T02:00:00Z', TOL, MTY, 1, 0), // no juega América: fuera
  ];

  it('toma todas las competiciones, del más reciente al más antiguo, antes del partido', () => {
    const form = buildAllCompetitionsForm(AME.id, matches, BEFORE);
    expect(form.map((f) => [f.competition.name, f.venue, f.result])).toEqual([
      ['Liga MX', 'home', 'G'],
      ['Leagues Cup', 'away', 'E'],
      ['CONCACAF Champions Cup', 'away', 'P'],
    ]);
  });

  it('da el rival, el marcador y la tanda de penales', () => {
    const [, cup] = buildAllCompetitionsForm(AME.id, matches, BEFORE);
    expect(cup.opponent).toEqual(SEA);
    expect(cup.score).toEqual({ home: 1, away: 1 });
    expect(cup.penalties).toEqual({ home: 3, away: 4 });
  });

  it('un partido ganado en tiempo extra cuenta como victoria', () => {
    const [aet] = buildAllCompetitionsForm(
      AME.id,
      [match('2026-11-20T02:00:00Z', MTY, AME, 1, 2, CCC, 'AET')],
      BEFORE,
    );
    expect(aet.result).toBe('G');
  });

  it('respeta el límite de partidos', () => {
    const many = Array.from({ length: 15 }, (_, i) =>
      match(
        `2026-10-${String(i + 1).padStart(2, '0')}T02:00:00Z`,
        AME,
        TOL,
        1,
        0,
      ),
    );
    const form = buildAllCompetitionsForm(AME.id, many, BEFORE, 10);
    expect(form).toHaveLength(10);
    expect(form[0].date).toBe('2026-10-15T02:00:00.000Z');
  });
});

describe('buildHeadToHead', () => {
  const meetings = [
    match('2026-11-23T01:00:00Z', MTY, AME, 0, 0), // empate
    match('2026-08-10T02:00:00Z', AME, MTY, 2, 1), // gana América de local
    match('2026-03-15T02:00:00Z', MTY, AME, 3, 1, CCC), // gana Monterrey
    match('2025-10-01T02:00:00Z', AME, MTY, 1, 1, LIGA, 'PEN', [5, 4]), // penales: empate
    match('2025-04-01T02:00:00Z', MTY, AME, 0, 1), // gana América de visitante
    match('2024-12-01T02:00:00Z', AME, MTY, 4, 0), // sexto: fuera del límite
    match('2026-12-05T02:00:00Z', AME, MTY, 1, 0), // posterior: fuera
    match('2026-09-01T02:00:00Z', AME, TOL, 5, 0), // otro rival: fuera
  ];
  // Partido analizado: América (local) vs Monterrey (visitante).
  const h2h = buildHeadToHead(AME.id, MTY.id, meetings, BEFORE, 5);

  it('últimos 5 entre los dos, en cualquier competición y localía', () => {
    expect(h2h.matches.map((m) => m.date.slice(0, 10))).toEqual([
      '2026-11-23',
      '2026-08-10',
      '2026-03-15',
      '2025-10-01',
      '2025-04-01',
    ]);
    expect(h2h.matches[2].competition.name).toBe('CONCACAF Champions Cup');
  });

  it('resume victorias de cada uno (por equipo, no por localía) y empates', () => {
    expect(h2h.summary).toEqual({
      matches: 5,
      homeTeamWins: 2, // América, como local y como visitante
      awayTeamWins: 1, // Monterrey
      draws: 2, // incluye el definido en penales
    });
  });

  it('el ganador por penales no cuenta como victoria', () => {
    const pens = h2h.matches[3];
    expect(pens.winnerTeamId).toBeNull();
    expect(pens.penalties).toEqual({ home: 5, away: 4 });
  });

  it('sin enfrentamientos previos', () => {
    expect(buildHeadToHead(AME.id, SEA.id, meetings, BEFORE)).toEqual({
      matches: [],
      summary: { matches: 0, homeTeamWins: 0, awayTeamWins: 0, draws: 0 },
    });
  });
});

describe('averageStats', () => {
  it('promedia cada campo ignorando los datos faltantes', () => {
    expect(
      averageStats([
        { shotsTotal: 10, shotsOnGoal: 4, possession: 55, corners: 6 },
        { shotsTotal: 14, shotsOnGoal: 6, possession: 45, corners: null },
        { shotsTotal: 12, shotsOnGoal: 5, possession: null, corners: 4 },
      ]),
    ).toEqual({
      matches: 3,
      shots: 12,
      shotsOnGoal: 5,
      possession: 50,
      corners: 5,
    });
  });

  it('sin partidos, todo null', () => {
    expect(averageStats([])).toEqual({
      matches: 0,
      shots: null,
      shotsOnGoal: null,
      possession: null,
      corners: null,
    });
  });
});
