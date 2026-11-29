import type { JournalGroup } from './journal-groups';
import type { FixtureHeader } from './fixture-header';
import type { MarketSummaryItem } from './market-summary';
import type { MarketView } from './market-view';

export type { MarketSideView, MarketView } from './market-view';
export type { CalibrationBin, MarketSummaryItem } from './market-summary';

/** Un partido de la bitácora de mercados. */
export interface MarketJournalItem extends FixtureHeader {
  /** upcoming: sin terminar (o aplazado). finished: terminado o excluido. */
  group: JournalGroup;
  counts: {
    markets: number;
    graded: number;
    pending: number;
    /** Mercados en los que se cumplió el lado más probable. */
    favoriteHits: number;
  };
  /** Del catálogo (1X2, goles, ambos anotan…, córners, tiros, tarjetas, primer tiempo). */
  markets: MarketView[];
}

/** GET /api/journal/markets */
export interface JournalMarketsPage {
  filters: {
    league: number | null;
    season: number | null;
    market: string | null;
    group: JournalGroup | null;
  };
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  items: MarketJournalItem[];
}

/** GET /api/journal/markets/summary */
export interface JournalMarketsSummary {
  filters: {
    league: number | null;
    season: number | null;
    market: string | null;
  };
  /** Con menos predicciones calificadas que esto, lowSample = true. */
  minCases: number;
  /** Qué significa cada número. */
  definitions: Record<string, string>;
  items: (MarketSummaryItem & {
    /** Partidos terminados de ese mercado que todavía no se pueden calificar (p. ej. sin estadísticas). */
    awaitingGrading: number;
  })[];
}
