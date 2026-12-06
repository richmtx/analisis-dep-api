/**
 * Desempeño real (sección live de /api/performance) a partir de la bitácora de
 * pronósticos previos. Las fórmulas reproducen las de la evaluación histórica
 * del servicio de modelos (run_desempeno.py / run_evaluation.py):
 *
 * - log loss: −ln p(resultado), con p recortada a 1e-15 (np.clip).
 * - Brier: Σ (p_i − o_i)² sobre local, empate y visitante (0 a 2).
 * - acierto: el resultado más probable (en empate de probabilidades gana el
 *   primero en orden local, empate, visitante, como np.argmax).
 * - desacuerdo: round(100 · max_i |modelo_i − mercado_i|, 9) en grupos [desde, hasta).
 * - calibración: las tres probabilidades de cada partido en rangos de 10 %
 *   con los bordes de np.linspace(0, 1, 11) y np.digitize.
 */
import { localDateOf, MEXICO_TZ } from '../football/timezone.util';
import { MIN_MARKET_CASES } from '../journal/market-summary';
import {
  brierScore,
  favorite,
  logLoss,
  type Outcome,
  type Probs,
} from '../journal/journal-metrics';

const OUTCOMES: Outcome[] = ['home', 'draw', 'away'];

/** Igual que en la bitácora de mercados. */
export const MIN_LIVE_MATCHES = MIN_MARKET_CASES;

/** Mismos grupos (ids, etiquetas y bordes) que desacuerdo.grupos del histórico. */
export const DISAGREEMENT_GROUPS = [
  { id: 'menos_de_5', label: 'Menos de 5 puntos', from: 0, to: 5 },
  { id: '5_a_10', label: 'De 5 a 10 puntos', from: 5, to: 10 },
  { id: '10_a_15', label: 'De 10 a 15 puntos', from: 10, to: 15 },
  { id: 'mas_de_15', label: 'Más de 15 puntos', from: 15, to: null },
] as const;

/** Partido terminado de la bitácora, listo para calificar. */
export interface LiveMatch {
  leagueId: number;
  kickoffAt: Date;
  model: Probs;
  /** Última captura antes del inicio, sin margen; null si no hubo. */
  market: Probs | null;
  outcome: Outcome;
}

export interface Scores {
  matches: number;
  /** Partidos en los que ocurrió el resultado más probable. */
  favoriteHits: number;
  /** Acierto del lado más probable (favoriteHits / matches). */
  accuracy: number | null;
  logLoss: number | null;
  brier: number | null;
}

export interface LiveBlock {
  /** Partidos terminados y calificados (con o sin momio). */
  graded: number;
  /** Calificados con momio antes del inicio: los únicos de la comparación. */
  withMarket: number;
  /** Calificados sin ningún momio antes del inicio: fuera de la comparación. */
  withoutMarket: number;
  /** Modelo y mercado sobre los mismos partidos (los que tienen momio). */
  model: Scores;
  market: Scores;
  /**
   * modelo − mercado. En log loss y Brier, negativo favorece al modelo; en
   * acierto, positivo favorece al modelo.
   */
  difference: {
    logLoss: number | null;
    brier: number | null;
    accuracy: number | null;
  };
  /** El modelo en todos los calificados, tengan o no momio (como modelo_todos_los_partidos). */
  modelAllMatches: Scores;
  /** Menos de MIN_LIVE_MATCHES partidos con momio. */
  lowSample: boolean;
  warning: string | null;
}

export function scores(
  rows: readonly { p: Probs; outcome: Outcome }[],
): Scores {
  const n = rows.length;
  if (!n) {
    return {
      matches: 0,
      favoriteHits: 0,
      accuracy: null,
      logLoss: null,
      brier: null,
    };
  }
  let ll = 0;
  let br = 0;
  let hits = 0;
  for (const { p, outcome } of rows) {
    ll += logLoss(p, outcome);
    br += brierScore(p, outcome);
    if (favorite(p) === outcome) hits++;
  }
  return {
    matches: n,
    favoriteHits: hits,
    accuracy: hits / n,
    logLoss: ll / n,
    brier: br / n,
  };
}

const diff = (a: number | null, b: number | null) =>
  a === null || b === null ? null : a - b;

type WithMarket = LiveMatch & { market: Probs };
const hasMarket = (m: LiveMatch): m is WithMarket => m.market !== null;

export function lowSampleWarning(withMarket: number): string | null {
  if (withMarket >= MIN_LIVE_MATCHES) return null;
  const what = withMarket === 1 ? 'partido calificado' : 'partidos calificados';
  return `Solo hay ${withMarket} ${what} con momio antes del inicio; con menos de ${MIN_LIVE_MATCHES} el resultado aún no dice mucho.`;
}

export function liveBlock(matches: readonly LiveMatch[]): LiveBlock {
  const both = matches.filter(hasMarket);
  const model = scores(both.map((m) => ({ p: m.model, outcome: m.outcome })));
  const market = scores(both.map((m) => ({ p: m.market, outcome: m.outcome })));
  const warning = lowSampleWarning(both.length);
  return {
    graded: matches.length,
    withMarket: both.length,
    withoutMarket: matches.length - both.length,
    model,
    market,
    difference: {
      logLoss: diff(model.logLoss, market.logLoss),
      brier: diff(model.brier, market.brier),
      accuracy: diff(model.accuracy, market.accuracy),
    },
    modelAllMatches: scores(
      matches.map((m) => ({ p: m.model, outcome: m.outcome })),
    ),
    lowSample: warning !== null,
    warning,
  };
}

// ---------------------------------------------------------------- semanas

/** YYYY-MM-DD ± días, sin pasar por la zona horaria. */
function addDays(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/** Lunes (YYYY-MM-DD) de la semana de `at` en hora de México. */
export function mexicoWeekStart(at: Date): string {
  const local = localDateOf(at, MEXICO_TZ);
  const [y, m, d] = local.split('-').map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0 = domingo
  return addDays(local, -((dow + 6) % 7));
}

export interface WeekPoint {
  /** Lunes y domingo de la semana, en hora de México (YYYY-MM-DD). */
  weekStart: string;
  weekEnd: string;
  /** Partidos que empezaron esa semana. */
  week: LiveBlock;
  /** Todos los partidos hasta el domingo de esa semana. */
  cumulative: LiveBlock;
}

/**
 * Una entrada por semana desde la primera hasta la última con partidos
 * calificados (las semanas sin partidos también, para que la gráfica no salte).
 */
export function weeklySeries(matches: readonly LiveMatch[]): WeekPoint[] {
  if (!matches.length) return [];
  const byWeek = new Map<string, LiveMatch[]>();
  for (const m of matches) {
    const w = mexicoWeekStart(m.kickoffAt);
    byWeek.set(w, [...(byWeek.get(w) ?? []), m]);
  }
  const weeks = [...byWeek.keys()].sort();
  const out: WeekPoint[] = [];
  const acc: LiveMatch[] = [];
  for (let w = weeks[0]; w <= weeks[weeks.length - 1]; w = addDays(w, 7)) {
    const these = byWeek.get(w) ?? [];
    acc.push(...these);
    out.push({
      weekStart: w,
      weekEnd: addDays(w, 6),
      week: liveBlock(these),
      cumulative: liveBlock(acc),
    });
  }
  return out;
}

// ------------------------------------------------------------- desacuerdo

/** Mayor diferencia en puntos entre modelo y mercado en los tres resultados. */
export function disagreementPoints(model: Probs, market: Probs): number {
  const gap = Math.max(...OUTCOMES.map((o) => Math.abs(model[o] - market[o])));
  // Como el histórico: 0.50 − 0.45 da 4.9999… en binario y debe caer en «de 5 a 10».
  return Math.round(100 * gap * 1e9) / 1e9;
}

export function disagreementGroupOf(points: number): string {
  const g = DISAGREEMENT_GROUPS.find(
    (g) => points >= g.from && (g.to === null || points < g.to),
  );
  return (g ?? DISAGREEMENT_GROUPS[0]).id;
}

export interface DifferentFavorite {
  /** Partidos en los que el resultado más probable del modelo no es el del mercado. */
  matches: number;
  modelRight: number;
  marketRight: number;
  /** Ocurrió el tercer resultado. */
  neither: number;
}

export interface DisagreementGroup {
  id: string;
  label: string;
  from: number;
  to: number | null;
  matches: number;
  accuracy: { model: number | null; market: number | null };
  logLoss: { model: number | null; market: number | null };
  differentFavorite: DifferentFavorite;
}

export interface Disagreement {
  /** Partidos con momio (la suma de los grupos). */
  matches: number;
  groups: DisagreementGroup[];
  differentFavorite: DifferentFavorite;
  meanPoints: number | null;
}

function differentFavorite(rows: readonly WithMarket[]): DifferentFavorite {
  const out = { matches: 0, modelRight: 0, marketRight: 0, neither: 0 };
  for (const r of rows) {
    const fm = favorite(r.model);
    const fk = favorite(r.market);
    if (fm === fk) continue;
    out.matches++;
    if (fm === r.outcome) out.modelRight++;
    else if (fk === r.outcome) out.marketRight++;
    else out.neither++;
  }
  return out;
}

export function disagreement(matches: readonly LiveMatch[]): Disagreement {
  const rows = matches.filter(hasMarket);
  const points = rows.map((r) => disagreementPoints(r.model, r.market));
  const groups = DISAGREEMENT_GROUPS.map((g) => {
    const these = rows.filter(
      (_, i) => disagreementGroupOf(points[i]) === g.id,
    );
    const model = scores(
      these.map((r) => ({ p: r.model, outcome: r.outcome })),
    );
    const market = scores(
      these.map((r) => ({ p: r.market, outcome: r.outcome })),
    );
    return {
      id: g.id,
      label: g.label,
      from: g.from,
      to: g.to,
      matches: these.length,
      accuracy: { model: model.accuracy, market: market.accuracy },
      logLoss: { model: model.logLoss, market: market.logLoss },
      differentFavorite: differentFavorite(these),
    };
  });
  return {
    matches: rows.length,
    groups,
    differentFavorite: differentFavorite(rows),
    meanPoints: rows.length
      ? points.reduce((a, b) => a + b, 0) / rows.length
      : null,
  };
}

// ------------------------------------------------------------- calibración

/** Bordes de np.linspace(0, 1, 11): 0.30000000000000004, 0.6000000000000001… */
const EDGES = Array.from({ length: 11 }, (_, i) => i * 0.1);

/** Índice del rango (0–9) como np.clip(np.digitize(p, edges) − 1, 0, 9). */
export function calibrationBin(p: number): number {
  let i = 0;
  for (let k = 0; k < EDGES.length; k++) if (p >= EDGES[k]) i = k;
  return Math.min(Math.max(i, 0), 9);
}

export interface CalibrationBin {
  range: string;
  from: number;
  to: number;
  cases: number;
  meanProbability: number | null;
  observedFrequency: number | null;
}

export function calibration(
  rows: readonly { p: Probs; outcome: Outcome }[],
): CalibrationBin[] {
  const bins = Array.from({ length: 10 }, () => ({ n: 0, p: 0, o: 0 }));
  for (const { p, outcome } of rows) {
    for (const o of OUTCOMES) {
      const b = bins[calibrationBin(p[o])];
      b.n++;
      b.p += p[o];
      b.o += o === outcome ? 1 : 0;
    }
  }
  return bins.map((b, i) => ({
    range: `${10 * i}–${10 * (i + 1)} %`,
    from: i / 10,
    to: (i + 1) / 10,
    cases: b.n,
    meanProbability: b.n ? b.p / b.n : null,
    observedFrequency: b.n ? b.o / b.n : null,
  }));
}

/** Calibración del modelo y del mercado sobre los partidos con momio (como el histórico). */
export function liveCalibration(matches: readonly LiveMatch[]) {
  const rows = matches.filter(hasMarket);
  return {
    matches: rows.length,
    model: calibration(rows.map((r) => ({ p: r.model, outcome: r.outcome }))),
    market: calibration(rows.map((r) => ({ p: r.market, outcome: r.outcome }))),
  };
}
