import type {
  CalibrationBin,
  Disagreement,
  LiveBlock,
  WeekPoint,
} from './performance-live';

export interface HistoricalStatus {
  /** false: historical es null (el servicio de modelos no respondió nunca). */
  available: boolean;
  /** true: se sirve la última copia buena porque la actualización más reciente falló. */
  stale: boolean;
  /** Motivo cuando historical es null o está viejo. */
  reason: string | null;
  /** Cuándo se obtuvo la copia que se sirve. */
  fetchedAt: string | null;
  lastAttemptAt: string | null;
  refreshEveryHours: number;
}

/** GET /api/performance */
export interface PerformanceResponse {
  filters: { league: number | null };
  generatedAt: string;
  /**
   * GET /performance del servicio de modelos (forma y nombres en español tal
   * cual), recortado a la liga si se pidió. null si el servicio no respondió.
   */
  historical: Record<string, unknown> | null;
  historicalStatus: HistoricalStatus;
  live: {
    /** Primer pronóstico previo guardado (inicio de la bitácora). */
    since: string | null;
    /** Pronósticos previos en la bitácora (terminados, pendientes y excluidos). */
    forecasts: number;
    graded: number;
    withMarket: number;
    withoutMarket: number;
    pending: number;
    excluded: number;
    minMatches: number;
    lowSample: boolean;
    warning: string | null;
    total: LiveBlock;
    leagues: ({ league: { id: number; name: string } } & LiveBlock)[];
    weekly: { timeZone: string; weeks: WeekPoint[] };
    disagreement: {
      groupsDefinition: {
        id: string;
        label: string;
        from: number;
        to: number | null;
      }[];
    } & Disagreement;
    calibration: {
      matches: number;
      model: CalibrationBin[];
      market: CalibrationBin[];
    };
    /** Los mercados nuevos no se duplican aquí: el frontend pide esta URL. */
    marketsSummary: { url: string; note: string };
  };
  definitions: Record<string, { title: string; text: string }>;
}
