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
  /** Desde response_schema_version 2: mercados de la misma matriz de marcadores. */
  score_matrix?: ModelScoreMatrix;
  /** over_0_5, under_0_5 … over_4_5, under_4_5 */
  totals?: Record<string, number>;
  team_totals?: { home: ModelTeamTotals; away: ModelTeamTotals };
  double_chance?: {
    home_or_draw: number;
    home_or_away: number;
    draw_or_away: number;
  };
  /** Probabilidad de que cada equipo deje su portería en cero. */
  clean_sheet?: { home: number; away: number };
  /** Diferencia local − visitante. */
  margin?: {
    away_3_plus: number;
    away_2: number;
    away_1: number;
    draw: number;
    home_1: number;
    home_2: number;
    home_3_plus: number;
  };
}

export interface ModelScoreMatrix {
  /** La cuadrícula va de 0 a max_goals goles por equipo. */
  max_goals: number;
  /** probabilities[local][visitante] */
  probabilities: number[][];
  /** Marcadores con más de max_goals goles de algún equipo. */
  other: number;
}

/** Goles de un equipo: 0, 1, 2, 3 o más. */
export interface ModelTeamTotals {
  '0': number;
  '1': number;
  '2': number;
  '3_plus': number;
}

/** Cuota de cierre de Pinnacle sin margen. null si el partido no está en el CSV de cuotas. */
export interface ModelMarket extends ModelOutcomes {
  source: 'pinnacle_closing';
  margin: number;
  odds: ModelOutcomes;
}

/**
 * Un conteo de extra_markets (córners, tiros a puerta o tarjetas de un equipo o
 * del partido). Cada mercado trae su propio model_version.
 */
export interface ModelCountMarket {
  model_version: string;
  /** Valor esperado del conteo. */
  expected: number;
  /** P(0), P(1), …; el último valor es P(distribution_max o más). */
  distribution: number[];
  distribution_max: number;
  /** over_3_5, under_3_5, … */
  lines: Record<string, number>;
  /** Solo en tarjetas: true si se usó el árbitro del partido. */
  referee_used?: boolean;
}

/** Desde response_schema_version 3: solo los mercados aprobados de la liga. */
export interface ModelExtraMarkets {
  corners?: {
    total?: ModelCountMarket;
    home?: ModelCountMarket;
    away?: ModelCountMarket;
  };
  shots_on_target?: {
    total?: ModelCountMarket;
    home?: ModelCountMarket;
    away?: ModelCountMarket;
  };
  cards?: { total?: ModelCountMarket };
  first_half?: {
    /** Resultado al descanso. */
    result?: ModelOutcomes & { model_version: string };
    /** Goles del primer tiempo. */
    goals?: ModelCountMarket;
  };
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
  /**
   * Desde response_schema_version 3. Falta si la liga no tiene mercados
   * aprobados o si el servicio no pudo calcularlos para este partido.
   */
  extra_markets?: ModelExtraMarkets;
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
  /** Forma de la respuesta; falta en servicios anteriores (= 1). */
  response_schema_version?: number;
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
