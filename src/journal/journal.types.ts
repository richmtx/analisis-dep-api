import type { JournalGroup } from './journal-groups';
import type {
  Competitor,
  FixtureStatusView,
  GoalsPair,
  MarketSource,
} from '../board/board.types';
import type {
  JournalSummary,
  MatchMetrics,
  MetricsGroup,
  Outcome,
  Probs,
} from './journal-metrics';

export interface JournalEntry {
  /** Id interno del partido (el de /api/fixtures/:id/analysis). */
  fixtureId: string;
  /** ISO 8601 en UTC. */
  kickoffAt: string;
  league: { id: number; name: string };
  season: { year: number; label: string };
  round: string;
  home: Competitor;
  away: Competitor;
  status: FixtureStatusView;
  /** null si no ha empezado. fulltime (minuto 90) es el que se evalúa. */
  score: { home: number; away: number; fulltime: GoalsPair | null } | null;
  /** Cuándo se hizo la captura que cuenta: la última antes de kickoffAt. */
  forecastAt: string;
  /**
   * Cuándo se capturó el mercado con el que se compara (siempre antes de
   * kickoffAt; puede ser posterior a forecastAt). null si no hay captura.
   */
  marketCapturedAt: string | null;
  /**
   * Captura que existía al hacer el pronóstico (pre_match_predictions.odds_snapshot_id).
   * Solo informativa: la comparación usa `market`.
   */
  forecastSnapshotId: number | null;
  modelVersion: string;
  /** Dixon-Coles. */
  model: Probs;
  /**
   * Mercado para comparar: la última captura de odds_snapshots antes del inicio.
   * null si no hubo ninguna antes del inicio.
   */
  market:
    | (Probs & {
        source: MarketSource;
        /** odds_snapshots.id */
        snapshotId: number;
        /** true si se capturó después de hacer el pronóstico. */
        capturedAfterForecast: boolean;
      })
    | null;
  /** Resultado al minuto 90; null si no ha terminado. */
  result: Outcome | null;
  /** finished cuenta en métricas; pending y excluded (ABD, AWD…) no. */
  metricsGroup: MetricsGroup;
  /** Solo en terminados que cuentan. */
  metrics: { model: MatchMetrics; market: MatchMetrics | null } | null;
}

export interface JournalPage {
  filters: {
    league: number | null;
    season: number | null;
    group: JournalGroup | null;
  };
  /** Cubre todo lo filtrado por liga y temporada, sin importar group. */
  summary: JournalSummary;
  page: number;
  pageSize: number;
  /** Pronósticos del grupo pedido (o todos, sin group). */
  total: number;
  totalPages: number;
  /** Del partido más reciente al más antiguo. */
  items: JournalEntry[];
}
