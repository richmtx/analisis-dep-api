/** Tipos de la respuesta de analisis-dep-model (analisis_model/service.py). */

export interface ModelOutcomes {
  home: number;
  draw: number;
  away: number;
}

export interface ModelTeam {
  /** Id interno (teams.id). */
  id: number;
  api_football_id: number;
  name: string;
}

export interface ModelDixonColes extends ModelOutcomes {
  expected_goals: { home: number; away: number };
  over_2_5: number;
  btts: number;
  top_scores: { home: number; away: number; probability: number }[];
}

/** Cuota de cierre de Pinnacle sin margen. null si el partido no está en el CSV de cuotas. */
export interface ModelMarket extends ModelOutcomes {
  source: 'pinnacle_closing';
  margin: number;
  odds: ModelOutcomes;
}

export interface ModelPrediction {
  /** Id de API-Football. */
  fixture_id: number;
  kickoff_at: string;
  status: string;
  home_team: ModelTeam;
  away_team: ModelTeam;
  model_version: string;
  history: {
    cutoff_date: string;
    matches: number;
    last_match_date: string | null;
  };
  elo: ModelOutcomes;
  dixon_coles: ModelDixonColes;
  market: ModelMarket | null;
  intervals: null;
}

export type ModelErrorCode =
  | 'not_found'
  | 'insufficient_history'
  | 'unsupported_competition'
  | 'model_error';

export interface ModelPredictionError {
  /** Id de API-Football. */
  fixture_id: number;
  code: ModelErrorCode;
  message: string;
}

/** POST /predictions */
export interface ModelPredictionsResponse {
  model_version: string;
  predictions: ModelPrediction[];
  errors: ModelPredictionError[];
}

/** Liga con modelo cargado, dentro de GET /health. */
export interface ModelSupportedLeague {
  api_football_id: number;
  name: string;
  /** Versión de los parámetros de esa liga; es la que trae cada predicción. */
  model_version: string;
  market: boolean;
}

/** GET /health (solo los campos que usa el backend). */
export interface ModelHealthResponse {
  status: 'ok' | 'degraded';
  /** Versión de Liga MX. */
  model_version: string | null;
  /** Falta en versiones del servicio anteriores a las ligas europeas. */
  supported_leagues?: ModelSupportedLeague[];
}
