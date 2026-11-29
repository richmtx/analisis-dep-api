import { SUPPORTED_LEAGUES } from '../football/leagues.catalog';
import {
  compareMarketLine,
  marketDef,
} from '../predictions/markets/market-catalog';
import { gradeSide } from '../predictions/markets/market-grading';
import { favorite, type Outcome, type Probs } from './journal-metrics';

/** Con menos predicciones calificadas, el resumen avisa que aún no dice mucho. */
export const MIN_MARKET_CASES = 30;

/** Una probabilidad calificada (un lado de un grupo partido-mercado-línea). */
export interface GradedSide {
  league: number;
  market: string;
  line: string;
  fixtureId: number;
  probability: number;
  isFavorite: boolean;
  hit: boolean;
  logLoss: number;
  brier: number;
}

export interface CalibrationBin {
  /** "0–10 %" … "90–100 %" */
  range: string;
  from: number;
  to: number;
  /** Probabilidades de este rango (cada lado de cada partido cuenta una vez). */
  cases: number;
  /** Probabilidad media predicha; null sin casos. */
  predicted: number | null;
  /** Frecuencia con la que ocurrió; null sin casos. */
  observed: number | null;
}

export interface MarketSummaryItem {
  league: { id: number; name: string };
  market: string;
  label: string;
  /** '' si el mercado no tiene línea. */
  line: string;
  /** Predicciones calificadas (partidos). */
  predictions: number;
  /** Partidos en los que se cumplió el lado más probable. */
  favoriteHits: number;
  /** favoriteHits / predictions. */
  favoriteAccuracy: number | null;
  /** Promedio por lado del log loss binario. Menor es mejor. */
  logLoss: number | null;
  /** Promedio por lado de (p − y)². Menor es mejor. */
  brier: number | null;
  calibration: CalibrationBin[];
  /** true con menos de MIN_MARKET_CASES predicciones calificadas. */
  lowSample: boolean;
  warning: string | null;
}

const BINS = 10;

export function calibrationBins(
  rows: readonly { probability: number; hit: boolean }[],
): CalibrationBin[] {
  const acc = Array.from({ length: BINS }, () => ({ n: 0, p: 0, y: 0 }));
  for (const r of rows) {
    const b = Math.min(Math.max(Math.floor(r.probability * BINS), 0), BINS - 1);
    acc[b].n++;
    acc[b].p += r.probability;
    acc[b].y += r.hit ? 1 : 0;
  }
  return acc.map((a, i) => ({
    range: `${i * 10}–${(i + 1) * 10} %`,
    from: i / BINS,
    to: (i + 1) / BINS,
    cases: a.n,
    predicted: a.n ? a.p / a.n : null,
    observed: a.n ? a.y / a.n : null,
  }));
}

export function lowSampleWarning(n: number): string | null {
  if (n >= MIN_MARKET_CASES) return null;
  return `Solo ${n === 1 ? 'hay 1 predicción calificada' : `hay ${n} predicciones calificadas`}; con menos de ${MIN_MARKET_CASES} el resultado aún no dice mucho.`;
}

const leagueName = (id: number) =>
  SUPPORTED_LEAGUES.find((l) => l.apiFootballId === id)?.name ?? String(id);

/** Resumen por liga, mercado y línea. */
export function summarizeMarkets(
  rows: readonly GradedSide[],
): MarketSummaryItem[] {
  const groups = new Map<string, GradedSide[]>();
  for (const r of rows) {
    const k = `${r.league}|${r.market}|${r.line}`;
    const g = groups.get(k);
    if (g) g.push(r);
    else groups.set(k, [r]);
  }
  const items: MarketSummaryItem[] = [];
  for (const g of groups.values()) {
    const { league, market, line } = g[0];
    const favorites = g.filter((r) => r.isFavorite);
    const predictions = new Set(g.map((r) => r.fixtureId)).size;
    const hits = favorites.filter((r) => r.hit).length;
    items.push({
      league: { id: league, name: leagueName(league) },
      market,
      label: marketDef(market)?.label ?? market,
      line,
      predictions,
      favoriteHits: hits,
      favoriteAccuracy: favorites.length ? hits / favorites.length : null,
      logLoss: g.reduce((a, r) => a + r.logLoss, 0) / g.length,
      brier: g.reduce((a, r) => a + r.brier, 0) / g.length,
      calibration: calibrationBins(g),
      lowSample: predictions < MIN_MARKET_CASES,
      warning: lowSampleWarning(predictions),
    });
  }
  return items.sort(compareSummaryItems);
}

const leagueOrder = (id: number) => {
  const i = SUPPORTED_LEAGUES.findIndex((l) => l.apiFootballId === id);
  return i < 0 ? 99 : i;
};

/** Orden de las ligas del catálogo, luego mercado y línea. */
export function compareSummaryItems(
  a: { league: { id: number }; market: string; line: string },
  b: { league: { id: number }; market: string; line: string },
): number {
  return (
    leagueOrder(a.league.id) - leagueOrder(b.league.id) ||
    compareMarketLine(a, b)
  );
}

/** Un mercado sin predicciones calificadas todavía. */
export function emptySummaryItem(
  league: number,
  market: string,
  line: string,
): MarketSummaryItem {
  return {
    league: { id: league, name: leagueName(league) },
    market,
    label: marketDef(market)?.label ?? market,
    line,
    predictions: 0,
    favoriteHits: 0,
    favoriteAccuracy: null,
    logLoss: null,
    brier: null,
    calibration: calibrationBins([]),
    lowSample: true,
    warning: lowSampleWarning(0),
  };
}

/**
 * El 1X2 de pre_match_predictions como lados calificados (local, empate y
 * visitante), con las mismas métricas por lado que los demás mercados.
 */
export function matchResultSides(
  league: number,
  fixtureId: number,
  p: Probs,
  outcome: Outcome,
): GradedSide[] {
  const fav = favorite(p);
  return (['home', 'draw', 'away'] as const).map((side) => ({
    league,
    market: 'match_result',
    line: '',
    fixtureId,
    probability: p[side],
    isFavorite: side === fav,
    ...gradeSide(p[side], side === outcome),
  }));
}
