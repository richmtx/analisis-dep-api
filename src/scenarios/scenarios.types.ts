import type { FixtureStatusView } from '../football/fixture-status';

export interface ScenarioTeamRef {
  /** teams.id */
  id: number;
  /** Id de API-Football: el que usan homeTeamId y awayTeamId de /hypothetical. */
  apiFootballId: number;
  name: string;
  logo: string | null;
}

export interface ScenarioFixtureView {
  /** Id interno (fixtures.id): el que se manda en fixedResults[].fixtureId. */
  id: number;
  apiFootballId: number;
  /** Tal cual de API-Football, p. ej. "Regular Season - 16". */
  round: string;
  /** En español, p. ej. "Jornada 16". */
  roundLabel: string;
  /** Inicio en UTC (ISO). */
  kickoffAt: string;
  /** Inicio en hora de México con su desfase, p. ej. 2026-12-13T08:00:00-06:00. */
  kickoffLocal: string;
  /** YYYY-MM-DD en hora de México. */
  date: string;
  /** HH:mm en hora de México. */
  time: string;
  status: FixtureStatusView;
  home: ScenarioTeamRef;
  away: ScenarioTeamRef;
  /** Probabilidad 1X2 (Dixon-Coles) del pronóstico guardado en la bitácora; null si aún no hay. */
  model: {
    home: number;
    draw: number;
    away: number;
    forecastAt: string;
    modelVersion: string;
  } | null;
}

export interface ScenarioRoundView {
  round: string;
  label: string;
  fixtures: ScenarioFixtureView[];
}

/** GET /api/scenarios/fixtures */
export interface ScenarioFixturesResponse {
  league: { id: number; name: string };
  season: { year: number; label: string };
  timezone: string;
  total: number;
  withForecast: number;
  rounds: ScenarioRoundView[];
}

/** Lo que agrega el backend a las respuestas de simulación del servicio. */
export interface ScenarioMeta {
  league: { id: number; name: string };
  /** Fecha de corte de los ratings (ratings_date del servicio, hora de México). */
  cutoffDate: string | null;
  cutoffRule: string | null;
  simulations: number | null;
  /** Cuándo la calculó el servicio para esta caché (ISO, UTC). */
  computedAt: string;
  fromCache: boolean;
  /** Resultados fijados (0 en la base). */
  fixedResults: number;
}
