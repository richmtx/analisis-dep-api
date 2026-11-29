import type { MarketSource } from '../board/board.types';
import type { FixtureHeader } from '../journal/fixture-header';
import type { MarketView } from '../journal/market-view';

/** Acierto histórico del lado más probable en ese mercado, línea y liga (de /api/journal/markets/summary). */
export interface PickHistory {
  /** Predicciones calificadas. */
  predictions: number;
  favoriteAccuracy: number | null;
  /** true con menos de 30 predicciones calificadas: el porcentaje aún no dice mucho. */
  lowSample: boolean;
  warning: string | null;
}

export interface PickMarket extends MarketView {
  history: PickHistory;
}

export interface PickOutcomes {
  home: number;
  draw: number;
  away: number;
}

export interface PickMatchResult {
  /** Dixon-Coles: la predicción vigente si no ha empezado; si ya empezó, el pronóstico previo. */
  model: PickOutcomes;
  modelVersion: string;
  /** Cuándo se calculó. ISO 8601. */
  computedAt: string;
  favoriteSide: 'home' | 'draw' | 'away';
  /**
   * Mercado de apuestas sin margen (última captura antes del inicio). Solo para
   * mostrar la diferencia como desacuerdo; null si no hay captura.
   */
  bettingMarket: (PickOutcomes & { source: MarketSource }) | null;
  /**
   * modelo − mercado por resultado (null sin mercado). Es desacuerdo entre los
   * dos, nunca una oportunidad de apuesta.
   */
  disagreement: PickOutcomes | null;
  disagreementNote: string;
  /** home/draw/away si ya terminó. */
  actual: string | null;
  favoriteHit: boolean | null;
  history: PickHistory;
}

export interface PickFixture extends FixtureHeader {
  matchResult: PickMatchResult | null;
  /** Mercados aprobados con sus probabilidades (la última predicción antes del inicio). */
  markets: PickMarket[];
  /** Por qué no hay mercados (o null si los hay). */
  unavailableReason: string | null;
}

/** GET /api/picks */
export interface PicksResponse {
  /** YYYY-MM-DD en hora de México. */
  date: string;
  timeZone: string;
  /** Rango UTC del día: [from, to). */
  range: { from: string; to: string };
  filters: { league: number | null; market: string | null };
  modelService: { available: boolean; reason: string | null };
  minCases: number;
  /** Por hora de inicio. */
  fixtures: PickFixture[];
}
