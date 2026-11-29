import type {
  ModelDixonColes,
  ModelPrediction,
} from '../predictions/model-service.types';
import {
  TeamMatchStats,
  averageTeamStats,
  selectDixonColesMarkets,
  toDixonColesMarkets,
  toEventView,
} from './full-analysis.util';

// Respuesta real del servicio (response_schema_version 2), recortada.
const V2_DC: ModelDixonColes = {
  home: 0.539,
  draw: 0.236,
  away: 0.223,
  expected_goals: { home: 1.71, away: 1.06 },
  over_2_5: 0.49,
  btts: 0.5,
  top_scores: [],
  score_matrix: {
    max_goals: 1,
    probabilities: [
      [0.1, 0.2],
      [0.3, 0.25],
    ],
    other: 0.15,
  },
  totals: {
    over_0_5: 0.95,
    under_0_5: 0.05,
    over_2_5: 0.49,
    under_2_5: 0.51,
    over_1_5: 0.8,
    under_1_5: 0.2,
  },
  team_totals: {
    home: { '0': 0.15, '1': 0.29, '2': 0.27, '3_plus': 0.29 },
    away: { '0': 0.32, '1': 0.36, '2': 0.21, '3_plus': 0.11 },
  },
  double_chance: { home_or_draw: 0.77, home_or_away: 0.76, draw_or_away: 0.46 },
  clean_sheet: { home: 0.32, away: 0.15 },
  margin: {
    away_3_plus: 0.03,
    away_2: 0.06,
    away_1: 0.14,
    draw: 0.24,
    home_1: 0.23,
    home_2: 0.17,
    home_3_plus: 0.15,
  },
};
const {
  score_matrix,
  totals,
  team_totals,
  double_chance,
  clean_sheet,
  margin,
  ...V1_DC
} = V2_DC;
void [score_matrix, totals, team_totals, double_chance, clean_sheet, margin];

const forecast = (dc: ModelDixonColes, iso: string, version = 'v-test') => ({
  response: { dixon_coles: dc, model_version: version } as ModelPrediction,
  computedAt: new Date(iso),
});
const KICKOFF = new Date('2026-11-29T15:00:00Z');

describe('toDixonColesMarkets', () => {
  it('convierte los mercados y ordena las líneas de goles', () => {
    const m = toDixonColesMarkets(V2_DC)!;
    expect(m.totals).toEqual([
      { line: 0.5, over: 0.95, under: 0.05 },
      { line: 1.5, over: 0.8, under: 0.2 },
      { line: 2.5, over: 0.49, under: 0.51 },
    ]);
    expect(m.scoreMatrix.probabilities[1][0]).toBe(0.3);
    expect(m.doubleChance).toEqual({
      homeOrDraw: 0.77,
      homeOrAway: 0.76,
      drawOrAway: 0.46,
    });
    expect(m.margin.home3Plus).toBe(0.15);
  });

  it('una respuesta de la versión 1 no trae mercados', () => {
    expect(toDixonColesMarkets(V1_DC as ModelDixonColes)).toBeNull();
  });
});

describe('selectDixonColesMarkets (pronóstico previo contra predicción guardada)', () => {
  const preV2 = forecast(V2_DC, '2026-11-28T10:00:00Z', 'pre');
  const preV1 = forecast(V1_DC, '2026-11-28T10:00:00Z', 'pre');
  const predV2 = forecast(V2_DC, '2026-11-29T12:00:00Z', 'actual');

  it('con pronóstico previo que trae los mercados, usa el pronóstico previo', () => {
    const v = selectDixonColesMarkets(preV2, predV2, KICKOFF);
    expect(v.available && v.source).toBe('pre_match');
    expect(v.available && v.modelVersion).toBe('pre');
    expect(v.available && v.afterKickoff).toBe(false);
  });

  it('con pronóstico previo sin mercados: null y motivo, aunque la predicción actual sí los traiga', () => {
    const v = selectDixonColesMarkets(preV1, predV2, KICKOFF);
    expect(v).toEqual({
      available: false,
      reason: 'pre_match_without_markets',
      message: expect.stringContaining('bitácora') as string,
    });
  });

  it('sin pronóstico previo, usa la predicción guardada', () => {
    const v = selectDixonColesMarkets(null, predV2, KICKOFF);
    expect(v.available && v.source).toBe('prediction');
  });

  it('marca si la predicción se calculó después del inicio (partido ya jugado)', () => {
    const late = forecast(V2_DC, '2026-11-30T00:00:00Z');
    const v = selectDixonColesMarkets(null, late, KICKOFF);
    expect(v.available && v.afterKickoff).toBe(true);
  });

  it('predicción sin mercados o sin predicción: null con motivo', () => {
    const v1 = forecast(V1_DC, '2026-11-29T12:00:00Z');
    expect(selectDixonColesMarkets(null, v1, KICKOFF)).toMatchObject({
      available: false,
      reason: 'prediction_without_markets',
    });
    expect(selectDixonColesMarkets(null, null, KICKOFF)).toMatchObject({
      available: false,
      reason: 'no_prediction',
    });
  });
});

describe('averageTeamStats', () => {
  const row = (over: Partial<TeamMatchStats>): TeamMatchStats => ({
    goalsFor: 1,
    goalsAgainst: 1,
    shots: null,
    shotsOnGoal: null,
    possession: null,
    corners: null,
    fouls: null,
    yellowCards: null,
    redCards: null,
    expectedGoals: null,
    ...over,
  });

  it('promedia cada dato y cuenta los partidos que entraron', () => {
    const a = averageTeamStats([
      row({
        goalsFor: 3,
        goalsAgainst: 0,
        shots: 18,
        possession: 60,
        expectedGoals: 2.1,
      }),
      row({
        goalsFor: 1,
        goalsAgainst: 2,
        shots: 10,
        possession: 40,
        expectedGoals: 0.9,
      }),
      // Partido viejo sin estadísticas: solo cuenta en goles.
      row({ goalsFor: 2, goalsAgainst: 1 }),
    ]);
    expect(a.matches).toBe(3);
    expect(a.goalsFor).toEqual({ average: 2, matches: 3 });
    expect(a.goalsAgainst).toEqual({ average: 1, matches: 3 });
    expect(a.shots).toEqual({ average: 14, matches: 2 });
    expect(a.possession).toEqual({ average: 50, matches: 2 });
    expect(a.expectedGoals.matches).toBe(2);
    expect(a.expectedGoals.average).toBeCloseTo(1.5, 12);
  });

  it('un dato que no trae ningún partido queda null con 0 partidos', () => {
    const a = averageTeamStats([row({}), row({})]);
    expect(a.corners).toEqual({ average: null, matches: 0 });
  });

  it('0 tarjetas cuenta como dato (no como faltante)', () => {
    const a = averageTeamStats([row({ redCards: 0 }), row({ redCards: 1 })]);
    expect(a.redCards).toEqual({ average: 0.5, matches: 2 });
  });

  it('sin partidos', () => {
    const a = averageTeamStats([]);
    expect(a.matches).toBe(0);
    expect(a.goalsFor).toEqual({ average: null, matches: 0 });
  });
});

describe('toEventView', () => {
  const base = {
    elapsed: 46,
    extra: null,
    teamId: 7,
    detail: 'Substitution 1',
    playerApiId: 1,
    playerName: 'J. Angulo',
    assistApiId: 2,
    assistName: 'E. del Villar',
    comments: null,
  };

  it('en un cambio, player sale y assist entra', () => {
    const e = toEventView({ ...base, type: 'subst' });
    expect(e.kind).toBe('substitution');
    expect(e.playerOut).toEqual({ apiFootballId: 1, name: 'J. Angulo' });
    expect(e.playerIn).toEqual({ apiFootballId: 2, name: 'E. del Villar' });
    expect(e.player).toBeNull();
    expect(e.assist).toBeNull();
  });

  it('en un gol, assist es la asistencia', () => {
    const e = toEventView({ ...base, type: 'Goal', detail: 'Normal Goal' });
    expect(e.kind).toBe('goal');
    expect(e.player?.name).toBe('J. Angulo');
    expect(e.assist?.name).toBe('E. del Villar');
    expect(e.playerIn).toBeNull();
  });

  it('en una tarjeta no hay asistencia', () => {
    const e = toEventView({ ...base, type: 'Card', detail: 'Yellow Card' });
    expect(e.kind).toBe('card');
    expect(e.assist).toBeNull();
  });
});
