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
  /** Pinnacle al cierre, sin margen. null si no hay cuota para este partido. */
  market: number | null;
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
  /** Extra: probabilidades de Elo (modelo secundario). */
  elo: { home: number; draw: number; away: number } | null;
  /** Extra: null si no hay modelo para la liga del partido. */
  modelVersion: string | null;
  /** Extra: si el servicio respondió pero no pudo predecir este partido. */
  modelError: ModelIssue | null;
}
