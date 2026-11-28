/**
 * Respuestas con la misma forma que las interfaces del frontend
 * (../analisis-dep/src/app/core/models). Los campos marcados como "extra" no
 * existen allá; el resto coincide nombre por nombre.
 */
import type { FormResult } from './form.util';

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
  form: { home: FormResult[]; away: FormResult[] };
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
