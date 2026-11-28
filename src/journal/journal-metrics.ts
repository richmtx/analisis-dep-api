/**
 * Métricas de la bitácora de pronósticos. Todo es 1X2 al minuto 90 (el
 * marcador "fulltime" de API-Football), que es lo que predice Dixon-Coles.
 */
import {
  FINISHED_STATUSES,
  LIVE_STATUSES,
  NOT_STARTED_STATUSES,
} from '../football/fixture-status';
import { latestCaptureBefore } from '../odds/market';

export type Outcome = 'home' | 'draw' | 'away';

export interface Probs {
  home: number;
  draw: number;
  away: number;
}

const OUTCOMES: Outcome[] = ['home', 'draw', 'away'];

/** Evita log(0) si un modelo diera probabilidad 0 al resultado. */
export const LOG_LOSS_EPSILON = 1e-15;

/** Con menos partidos terminados, el resumen lleva un aviso. */
export const MIN_CONCLUSIVE_MATCHES = 100;

/** Resultado al minuto 90; null si falta el marcador. */
export function outcomeFromScore(
  home: number | null,
  away: number | null,
): Outcome | null {
  if (home === null || away === null) return null;
  return home > away ? 'home' : home < away ? 'away' : 'draw';
}

/** −ln p(resultado). Menor es mejor; un pronóstico uniforme da ln 3 ≈ 1.0986. */
export function logLoss(p: Probs, outcome: Outcome): number {
  return -Math.log(Math.max(p[outcome], LOG_LOSS_EPSILON));
}

/**
 * Brier multiclase: Σ (p_i − o_i)² sobre local, empate y visitante. Va de 0
 * (perfecto) a 2; un pronóstico uniforme da 2/3.
 */
export function brierScore(p: Probs, outcome: Outcome): number {
  return OUTCOMES.reduce(
    (acc, o) => acc + (p[o] - (o === outcome ? 1 : 0)) ** 2,
    0,
  );
}

/** Resultado con mayor probabilidad (en empate de probabilidades: local, empate, visitante). */
export function favorite(p: Probs): Outcome {
  return OUTCOMES.reduce((best, o) => (p[o] > p[best] ? o : best), 'home');
}

/**
 * ¿El pronóstico se hizo antes del inicio? Solo esos entran en la bitácora. Se
 * compara contra la hora de inicio vigente del partido: si se adelantó después
 * de pronosticarlo y el pronóstico quedó después del inicio, no cuenta.
 */
export function isPreMatchForecast(computedAt: Date, kickoffAt: Date): boolean {
  return computedAt.getTime() < kickoffAt.getTime();
}

/** Deja fuera los pronósticos hechos en el inicio o después. */
export function selectPreMatchForecasts<
  T extends { computedAt: Date; kickoffAt: Date },
>(rows: readonly T[]): T[] {
  return rows.filter((r) => isPreMatchForecast(r.computedAt, r.kickoffAt));
}

/**
 * Captura de mercado con la que se compara un pronóstico: la última hecha
 * estrictamente antes del inicio del partido, aunque sea posterior al momento
 * del pronóstico. Una captura al inicio o después (cuotas en vivo) nunca cuenta.
 */
export function comparisonSnapshot<T extends { capturedAt: Date }>(
  snapshots: readonly T[],
  kickoffAt: Date,
): T | null {
  return latestCaptureBefore(snapshots, kickoffAt);
}

/**
 * finished: terminado con marcador al 90 (cuenta en métricas).
 * pending: sin empezar, en juego o aplazado.
 * excluded: suspendido, cancelado, adjudicado por la mesa (ABD, AWD, WO, CANC, SUSP…)
 * o terminado sin marcador al 90. No cuenta en métricas.
 */
export type MetricsGroup = 'finished' | 'pending' | 'excluded';

const PENDING = [...NOT_STARTED_STATUSES, ...LIVE_STATUSES, 'PST'] as string[];

export function metricsGroup(
  statusShort: string,
  outcome: Outcome | null,
): MetricsGroup {
  if ((FINISHED_STATUSES as readonly string[]).includes(statusShort)) {
    return outcome ? 'finished' : 'excluded';
  }
  return PENDING.includes(statusShort) ? 'pending' : 'excluded';
}

export interface MatchMetrics {
  logLoss: number;
  brier: number;
}

export function matchMetrics(p: Probs, outcome: Outcome): MatchMetrics {
  return { logLoss: logLoss(p, outcome), brier: brierScore(p, outcome) };
}

export interface SummaryInput {
  model: Probs;
  market: Probs | null;
  outcome: Outcome | null;
  group: MetricsGroup;
}

export interface Aggregate {
  matches: number;
  logLoss: number | null;
  brier: number | null;
  /** Partidos en los que el resultado fue el favorito. */
  favoriteHits: number;
  /** favoriteHits / matches. */
  favoriteAccuracy: number | null;
}

export interface JournalSummary {
  forecasts: number;
  finished: number;
  pending: number;
  /** Suspendidos, cancelados o adjudicados: no cuentan en métricas. */
  excluded: number;
  /** Modelo sobre todos los terminados (tengan o no mercado). */
  model: Aggregate;
  /**
   * Modelo contra mercado sobre los mismos partidos terminados que tienen ambos.
   * difference = modelo − mercado: en log loss y Brier, negativo favorece al modelo;
   * en acierto del favorito, positivo favorece al modelo.
   */
  comparison: {
    matches: number;
    model: Aggregate;
    market: Aggregate;
    difference: {
      logLoss: number | null;
      brier: number | null;
      favoriteAccuracy: number | null;
    };
  };
  /** Aviso cuando hay menos de MIN_CONCLUSIVE_MATCHES terminados. */
  warning: string | null;
}

function aggregate(rows: { p: Probs; outcome: Outcome }[]): Aggregate {
  const n = rows.length;
  if (!n) {
    return {
      matches: 0,
      logLoss: null,
      brier: null,
      favoriteHits: 0,
      favoriteAccuracy: null,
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
    logLoss: ll / n,
    brier: br / n,
    favoriteHits: hits,
    favoriteAccuracy: hits / n,
  };
}

const diff = (a: number | null, b: number | null) =>
  a === null || b === null ? null : a - b;

export function summarize(entries: readonly SummaryInput[]): JournalSummary {
  const finished = entries.filter(
    (e): e is SummaryInput & { outcome: Outcome } =>
      e.group === 'finished' && e.outcome !== null,
  );
  const both = finished.filter(
    (e): e is typeof e & { market: Probs } => e.market !== null,
  );
  const modelBoth = aggregate(
    both.map((e) => ({ p: e.model, outcome: e.outcome })),
  );
  const marketBoth = aggregate(
    both.map((e) => ({ p: e.market, outcome: e.outcome })),
  );

  return {
    forecasts: entries.length,
    finished: finished.length,
    pending: entries.filter((e) => e.group === 'pending').length,
    excluded: entries.filter((e) => e.group === 'excluded').length,
    model: aggregate(finished.map((e) => ({ p: e.model, outcome: e.outcome }))),
    comparison: {
      matches: both.length,
      model: modelBoth,
      market: marketBoth,
      difference: {
        logLoss: diff(modelBoth.logLoss, marketBoth.logLoss),
        brier: diff(modelBoth.brier, marketBoth.brier),
        favoriteAccuracy: diff(
          modelBoth.favoriteAccuracy,
          marketBoth.favoriteAccuracy,
        ),
      },
    },
    warning:
      finished.length < MIN_CONCLUSIVE_MATCHES
        ? `Solo hay ${finished.length} ${finished.length === 1 ? 'partido terminado' : 'partidos terminados'} con pronóstico previo; con menos de ${MIN_CONCLUSIVE_MATCHES} los números todavía no son concluyentes.`
        : null,
  };
}
