import {
  MatchFacts,
  TeamStatsInput,
  buildMatchFacts,
  countedCaptures,
  definitiveStats,
  gradeSide,
  resolveGroup,
} from './market-grading';

const team = (over: Partial<TeamStatsInput> = {}): TeamStatsInput => ({
  corners: 5,
  shotsOnGoal: 4,
  yellowCards: 2,
  redCards: 0,
  shotsTotal: 12,
  passesTotal: 400,
  fouls: 11,
  ...over,
});

const facts = (over: Partial<MatchFacts> = {}): MatchFacts => ({
  statusShort: 'FT',
  fulltime: { home: 2, away: 1 },
  halftime: { home: 0, away: 1 },
  stats: definitiveStats(
    new Date('2026-11-29T22:00:00Z'),
    team(),
    team({ corners: 3, shotsOnGoal: 6, yellowCards: 3, redCards: 1 }),
  ),
  ...over,
});

/** Lados que se cumplen de un grupo. */
function hits(market: string, line: string, sides: string[], f = facts()) {
  const r = resolveGroup(market, line, f);
  if (r.kind !== 'resolved') throw new Error(`pendiente: ${r.reason}`);
  return { actual: r.actual, hit: sides.filter((s) => r.occurred(s)) };
}

describe('resolveGroup: mercados del marcador final (2-1)', () => {
  it('goles totales over/under', () => {
    expect(hits('goals_total', '2.5', ['over', 'under'])).toEqual({
      actual: '3',
      hit: ['over'],
    });
    expect(hits('goals_total', '3.5', ['over', 'under']).hit).toEqual([
      'under',
    ]);
  });

  it('ambos anotan y portería a cero', () => {
    expect(hits('btts', '', ['yes', 'no'])).toEqual({
      actual: '2-1',
      hit: ['yes'],
    });
    expect(hits('clean_sheet_home', '', ['yes', 'no']).hit).toEqual(['no']);
    const zeroAway = facts({ fulltime: { home: 1, away: 0 } });
    expect(hits('clean_sheet_home', '', ['yes', 'no'], zeroAway).hit).toEqual([
      'yes',
    ]);
    expect(hits('clean_sheet_away', '', ['yes', 'no'], zeroAway).hit).toEqual([
      'no',
    ]);
    expect(hits('btts', '', ['yes', 'no'], zeroAway).hit).toEqual(['no']);
  });

  it('doble oportunidad: los lados se traslapan', () => {
    const sides = ['home_or_draw', 'home_or_away', 'draw_or_away'];
    expect(hits('double_chance', '', sides).hit).toEqual([
      'home_or_draw',
      'home_or_away',
    ]);
    const draw = facts({ fulltime: { home: 1, away: 1 } });
    expect(hits('double_chance', '', sides, draw).hit).toEqual([
      'home_or_draw',
      'draw_or_away',
    ]);
  });

  it('marcador exacto y 1X2', () => {
    expect(hits('correct_score', '', ['1-0', '2-1', '1-1'])).toEqual({
      actual: '2-1',
      hit: ['2-1'],
    });
    expect(hits('match_result', '', ['home', 'draw', 'away'])).toEqual({
      actual: 'home',
      hit: ['home'],
    });
  });

  it('sin marcador al 90: pendiente', () => {
    expect(resolveGroup('btts', '', facts({ fulltime: null }))).toEqual({
      kind: 'pending',
      reason: 'missing_score',
    });
  });
});

describe('resolveGroup: primer tiempo (0-1 al descanso)', () => {
  it('resultado y goles del primer tiempo', () => {
    expect(hits('first_half_result', '', ['home', 'draw', 'away'])).toEqual({
      actual: 'away',
      hit: ['away'],
    });
    expect(hits('first_half_goals', '0.5', ['over', 'under']).hit).toEqual([
      'over',
    ]);
    expect(hits('first_half_goals', '1.5', ['over', 'under']).hit).toEqual([
      'under',
    ]);
  });

  it('sin marcador al descanso: pendiente', () => {
    expect(
      resolveGroup('first_half_result', '', facts({ halftime: null })),
    ).toEqual({ kind: 'pending', reason: 'missing_halftime' });
  });
});

describe('resolveGroup: estadísticas', () => {
  it('córners y tiros a puerta por equipo y totales', () => {
    expect(hits('corners_home', '4.5', ['over', 'under'])).toEqual({
      actual: '5',
      hit: ['over'],
    });
    expect(hits('corners_away', '3.5', ['over', 'under'])).toEqual({
      actual: '3',
      hit: ['under'],
    });
    expect(hits('corners_total', '7.5', ['over', 'under']).actual).toBe('8');
    expect(hits('shots_on_target_home', '3.5', ['over', 'under']).hit).toEqual([
      'over',
    ]);
    expect(hits('shots_on_target_away', '5.5', ['over', 'under'])).toEqual({
      actual: '6',
      hit: ['over'],
    });
    expect(hits('shots_on_target_total', '9.5', ['over', 'under']).actual).toBe(
      '10',
    );
  });

  it('tarjetas: cada roja cuenta como una tarjeta más', () => {
    // Local 2 amarillas; visitante 3 amarillas + 1 roja = 4. Total 6.
    // Sin contar la roja serían 5 y en la línea 5.5 ganaría el under.
    expect(hits('cards_total', '5.5', ['over', 'under'])).toEqual({
      actual: '6',
      hit: ['over'],
    });
    expect(hits('cards_total', '6.5', ['over', 'under']).hit).toEqual([
      'under',
    ]);
  });

  it('una expulsión por doble amarilla también suma la roja', () => {
    const stats = definitiveStats(
      new Date(),
      team({ yellowCards: 2, redCards: 1 }),
      team({ yellowCards: 0, redCards: 0 }),
    );
    expect(stats?.cards).toEqual({ home: 3, away: 0 });
  });

  it('sin estadísticas: pendiente (no se califica)', () => {
    const r = resolveGroup('corners_home', '4.5', facts({ stats: null }));
    expect(r).toEqual({ kind: 'pending', reason: 'missing_stats' });
    // Pero los mercados del marcador sí se califican.
    expect(
      resolveGroup('goals_total', '2.5', facts({ stats: null })).kind,
    ).toBe('resolved');
  });
});

describe('definitiveStats', () => {
  const at = new Date('2026-11-29T22:00:00Z');

  it('solo con la descarga definitiva (details_fetched_at)', () => {
    expect(definitiveStats(null, team(), team())).toBeNull();
    expect(definitiveStats(at, team(), team())).not.toBeNull();
  });

  it('faltan los dos equipos o un dato: null', () => {
    expect(definitiveStats(at, team(), undefined)).toBeNull();
    expect(definitiveStats(at, team({ corners: null }), team())).toBeNull();
    expect(definitiveStats(at, team(), team({ redCards: null }))).toBeNull();
  });

  it('un renglón vacío (0 tiros, 0 pases, 0 faltas) es un dato que no llegó', () => {
    const empty = team({
      shotsTotal: 0,
      passesTotal: null,
      fouls: 0,
      corners: 0,
      shotsOnGoal: 0,
      yellowCards: 0,
    });
    expect(definitiveStats(at, team(), empty)).toBeNull();
  });

  it('buildMatchFacts arma marcador, descanso y estadísticas', () => {
    const f = buildMatchFacts({
      statusShort: 'FT',
      fulltimeHome: 1,
      fulltimeAway: 1,
      halftimeHome: null,
      halftimeAway: null,
      detailsFetchedAt: null,
      homeStats: team(),
      awayStats: team(),
    });
    expect(f).toEqual({
      statusShort: 'FT',
      fulltime: { home: 1, away: 1 },
      halftime: null,
      stats: null,
    });
  });
});

describe('resolveGroup: partidos sin terminar', () => {
  it.each([
    ['NS', 'upcoming'],
    ['TBD', 'upcoming'],
    ['1H', 'in_play'],
    ['HT', 'in_play'],
    ['PST', 'postponed'],
    ['CANC', 'void'],
    ['ABD', 'void'],
    ['AWD', 'void'],
  ])('%s → pendiente (%s)', (statusShort, reason) => {
    expect(resolveGroup('btts', '', facts({ statusShort }))).toEqual({
      kind: 'pending',
      reason,
    });
  });

  it('AET y PEN se califican con el marcador al minuto 90', () => {
    const f = facts({ statusShort: 'PEN', fulltime: { home: 1, away: 1 } });
    expect(hits('match_result', '', ['home', 'draw', 'away'], f).hit).toEqual([
      'draw',
    ]);
  });
});

describe('gradeSide', () => {
  it('log loss binario y Brier', () => {
    const yes = gradeSide(0.8, true);
    expect(yes.hit).toBe(true);
    expect(yes.logLoss).toBeCloseTo(-Math.log(0.8), 12);
    expect(yes.brier).toBeCloseTo(0.04, 12);
    const no = gradeSide(0.8, false);
    expect(no.logLoss).toBeCloseTo(-Math.log(0.2), 12);
    expect(no.brier).toBeCloseTo(0.64, 12);
  });

  it('los dos lados de una línea dan las mismas métricas', () => {
    const over = gradeSide(0.3, false);
    const under = gradeSide(0.7, true);
    expect(over.logLoss).toBeCloseTo(under.logLoss, 12);
    expect(over.brier).toBeCloseTo(under.brier, 12);
  });

  it('probabilidad 0 o 1 no da infinito', () => {
    expect(Number.isFinite(gradeSide(0, true).logLoss)).toBe(true);
    expect(Number.isFinite(gradeSide(1, false).logLoss)).toBe(true);
  });
});

describe('countedCaptures', () => {
  const kickoff = new Date('2026-11-29T20:00:00Z');
  const row = (market: string, line: string, at: string, side = 'over') => ({
    market,
    line,
    side,
    capturedAt: new Date(at),
  });

  it('cuenta solo la última captura de cada grupo antes del inicio', () => {
    const rows = [
      row('goals_total', '2.5', '2026-11-28T10:00:00Z'),
      row('goals_total', '2.5', '2026-11-28T10:00:00Z', 'under'),
      row('goals_total', '2.5', '2026-11-29T18:00:00Z'),
      row('goals_total', '2.5', '2026-11-29T18:00:00Z', 'under'),
      row('btts', '', '2026-11-28T10:00:00Z', 'yes'),
    ];
    expect(countedCaptures(rows, kickoff)).toEqual([rows[2], rows[3], rows[4]]);
  });

  it('una captura al inicio o después nunca cuenta', () => {
    const rows = [
      row('goals_total', '2.5', '2026-11-29T19:00:00Z'),
      row('goals_total', '2.5', '2026-11-29T20:00:00Z'),
      row('goals_total', '2.5', '2026-11-29T21:00:00Z'),
    ];
    expect(countedCaptures(rows, kickoff)).toEqual([rows[0]]);
  });

  it('si el inicio se adelanta, cuenta la última antes del nuevo inicio', () => {
    const rows = [
      row('btts', '', '2026-11-29T10:00:00Z', 'yes'),
      row('btts', '', '2026-11-29T19:30:00Z', 'yes'),
    ];
    expect(countedCaptures(rows, new Date('2026-11-29T19:00:00Z'))).toEqual([
      rows[0],
    ]);
  });
});
