/**
 * Respuestas con la misma forma que las interfaces del frontend
 * (../analisis-dep/src/app/core/models). Los campos marcados como "extra" no
 * existen allá; el resto coincide nombre por nombre.
 */
import type { FixtureStatusView } from '../football/fixture-status';
import type { SeasonRef } from '../football/seasons.service';
import type { FormResult } from './form.util';
import type {
  AllCompetitionsFormEntry,
  HeadToHead,
  StatsAverage,
} from './match-history.util';

export type { AllCompetitionsFormEntry, HeadToHead, StatsAverage };

export type { FixtureStatusView, SeasonRef };

export type OutcomeKey = 'home' | 'draw' | 'away';

export interface OutcomeProbability {
  outcome: OutcomeKey;
  /** Dixon-Coles. null si el modelo no está disponible para este partido. */
  model: number | null;
  /**
   * Mercado sin margen. Su origen está en marketSource: captura de The Odds API
   * (temporada actual) o Pinnacle al cierre (temporadas pasadas). null si no hay.
   */
  market: number | null;
}

/** Extra: de dónde viene "market" y cuándo se capturó. */
export interface MarketSource {
  /**
   * snapshot: última captura de The Odds API antes del inicio (temporada actual).
   * closing: cuota de cierre de Pinnacle del servicio de modelos (temporadas pasadas).
   */
  kind: 'snapshot' | 'closing';
  /** "pinnacle" o "average" (promedio de varias casas). */
  bookmaker: string;
  /** Para mostrar: "Pinnacle", "Promedio de 9 casas" o "Pinnacle al cierre". */
  label: string;
  /** ISO 8601 de la captura; null en closing. */
  capturedAt: string | null;
  /** Casas que entraron en el cálculo. */
  bookmakersCount: number;
  /** Margen de la casa (suma de probabilidades implícitas − 1); null si no se conoce. */
  margin: number | null;
}

export interface Competitor {
  /** Id interno del equipo (teams.id). */
  id: string;
  name: string;
  shortName: string;
}

/** Motivo por el que el servicio no predijo un partido (extra). */
export interface ModelIssue {
  code: string;
  message: string;
}

export interface GoalsPair {
  home: number;
  away: number;
}

/** Extra: marcador; solo existe si el partido ya empezó. */
export interface ScoreView {
  /** Goles totales (incluye tiempo extra, no penales). */
  home: number;
  away: number;
  halftime: GoalsPair | null;
  /** Al minuto 90; es el que decide local/empate/visitante en los pronósticos. */
  fulltime: GoalsPair | null;
  extratime: GoalsPair | null;
  penalties: GoalsPair | null;
}

export interface SportEvent {
  /** Id interno del partido (fixtures.id); es el que recibe /fixtures/:id/analysis. */
  id: string;
  sport: 'futbol';
  /** ISO 8601 en UTC. */
  startTime: string;
  home: Competitor;
  away: Competitor;
  venue: string | null;
  surface: string | null;
  probabilities: OutcomeProbability[];
  /** Extra: origen de probabilities[].market; null si no hay mercado. */
  marketSource: MarketSource | null;
  /** Extra: null si hay predicción o si el modelo entero no está disponible. */
  modelError: ModelIssue | null;
  /** Extra: por jugar, en juego, terminado, suspendido… */
  status: FixtureStatusView;
  /** Extra: null si el partido no ha empezado. */
  score: ScoreView | null;
  /**
   * Extra: minuto del partido en juego (elapsed) y compensación (extra, p. ej.
   * 90+3). null si no está en juego.
   */
  minute: { elapsed: number; extra: number | null } | null;
  /** Extra: ISO 8601 de la última actualización en vivo; null si nunca la tuvo. */
  liveUpdatedAt: string | null;
  /**
   * Extra: true si hay pronóstico previo en la bitácora (pre_match_predictions).
   * null en temporadas pasadas.
   */
  hasPreMatchPrediction: boolean | null;
}

export interface DailyBoard {
  date: string;
  sport: 'futbol';
  competition: string;
  round: string;
  updatedAt: string;
  events: SportEvent[];
  /** Extra: false si el servicio de modelos no respondió. */
  modelAvailable: boolean;
  /** Extra: versión del modelo de la liga; null si no hay modelo para ella o no respondió. */
  modelVersion: string | null;
  /** Extra: por qué no está disponible el modelo. */
  modelUnavailableReason: string | null;
  /** Extra: temporada a la que pertenece la fecha; null si cae entre temporadas. */
  season: SeasonRef | null;
  /** Extra: true si la fecha pertenece a la temporada actual. */
  isCurrentSeason: boolean;
}

export interface ExpectedScore {
  label: string;
  home: number;
  away: number;
}

export interface PropositionProbability {
  id: string;
  label: string;
  probability: number;
}

export interface ScoreProbability {
  home: number;
  away: number;
  probability: number;
}

export interface EventAnalysis {
  eventId: string;
  /** null mientras no haya intervalos. */
  confidenceLevel: number | null;
  intervals: null;
  expected: ExpectedScore | null;
  propositions: PropositionProbability[];
  likelyScores: ScoreProbability[];
  /** Forma solo en la liga del partido (W/D/L, del más reciente al más antiguo). */
  form: { home: FormResult[]; away: FormResult[] };
  /** Extra: últimos 10 partidos de cada equipo en todas las competiciones (G/E/P). */
  formAllCompetitions: {
    home: AllCompetitionsFormEntry[];
    away: AllCompetitionsFormEntry[];
  };
  /** Extra: últimos 5 enfrentamientos en cualquier competición y su resumen. */
  headToHead: HeadToHead;
  /**
   * Extra: promedio de tiros, tiros a puerta, posesión y córners de cada equipo
   * en sus últimos 5 partidos de liga con estadísticas.
   */
  recentLeagueStats: { home: StatsAverage; away: StatsAverage };
  keyFactors: null;
  absences: null;
  weather: null;
  /** Extra: Dixon-Coles y mercado, igual que en SportEvent. */
  probabilities: OutcomeProbability[];
  /** Extra: origen de probabilities[].market; null si no hay mercado. */
  marketSource: MarketSource | null;
  /** Extra: probabilidades de Elo (modelo secundario). */
  elo: { home: number; draw: number; away: number } | null;
  /** Extra: null si no hay modelo para la liga del partido. */
  modelVersion: string | null;
  /** Extra: si el servicio respondió pero no pudo predecir este partido. */
  modelError: ModelIssue | null;
}
