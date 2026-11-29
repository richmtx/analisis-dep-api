import type { StandingsView } from '../standings/standings.service';
import type { EventAnalysis, HeadToHead, MarketSource } from './board.types';
import type {
  DixonColesMarketsView,
  MatchEventView,
  PersonRef,
  TeamStatsAverages,
} from './full-analysis.util';

export type { DixonColesMarketsView, MatchEventView, TeamStatsAverages };

/** Una captura de cuotas hecha antes del inicio. */
export interface MarketHistoryPoint {
  /** ISO 8601 */
  capturedAt: string;
  source: MarketSource;
  /** Sin margen. */
  probabilities: { home: number; draw: number; away: number };
  /** Cuotas decimales (en "average", el promedio de las casas). */
  odds: { home: number; draw: number; away: number };
}

export interface TeamComparedStats {
  /** Últimos 5 partidos de liga de esta temporada antes del partido. */
  last5: TeamStatsAverages;
  /** Todos los partidos de liga de esta temporada antes del partido. */
  season: TeamStatsAverages;
}

/** Estadísticas de un equipo en el partido. null = la API no trae ese dato. */
export interface MatchTeamStatsView {
  shotsTotal: number | null;
  shotsOnGoal: number | null;
  shotsOffGoal: number | null;
  shotsBlocked: number | null;
  shotsInsideBox: number | null;
  shotsOutsideBox: number | null;
  possession: number | null;
  corners: number | null;
  fouls: number | null;
  offsides: number | null;
  yellowCards: number | null;
  redCards: number | null;
  saves: number | null;
  passesTotal: number | null;
  passesAccurate: number | null;
  passesPct: number | null;
  expectedGoals: number | null;
  goalsPrevented: number | null;
}

export interface LineupPlayerView {
  player: PersonRef;
  number: number | null;
  /** G, D, M, F */
  position: string | null;
  /** "fila:columna" en la formación; null en suplentes. */
  grid: string | null;
}

export interface LineupView {
  formation: string | null;
  coach: PersonRef | null;
  startXI: LineupPlayerView[];
  substitutes: LineupPlayerView[];
}

/** Lo que pasó en el partido; solo si ya se jugó o está en juego. */
export interface MatchDetails {
  /**
   * Cuándo se descargaron estadísticas, alineaciones y eventos. null si aún no
   * (en juego, o terminado hace menos de una hora: los trae la descarga de
   * datos extra).
   */
  detailsFetchedAt: string | null;
  statistics: {
    home: MatchTeamStatsView | null;
    away: MatchTeamStatsView | null;
  };
  lineups: { home: LineupView | null; away: LineupView | null };
  /** En orden del partido. */
  events: MatchEventView[];
}

/** GET /api/fixtures/:id/full: todo lo de /analysis más lo siguiente. */
export interface FullAnalysis extends EventAnalysis {
  /** Últimos 10 enfrentamientos (en /analysis son 5). */
  headToHead: HeadToHead;
  /** Mercados de Dixon-Coles del pronóstico previo (o de la predicción, si no hay previo). */
  dixonColesMarkets: DixonColesMarketsView;
  /** Tabla de la liga con los dos equipos marcados; null si no hay (ver standingsUnavailableReason). */
  standings: StandingsView | null;
  standingsUnavailableReason: string | null;
  teamStats: { home: TeamComparedStats; away: TeamComparedStats };
  /** Capturas de cuotas antes del inicio, de la más antigua a la más reciente. */
  marketHistory: MarketHistoryPoint[];
  /** null si el partido no ha empezado (o se aplazó o canceló). */
  match: MatchDetails | null;
}
