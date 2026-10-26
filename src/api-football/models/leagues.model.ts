import { ApiFootballEnvelope } from './common.model';

/** GET /leagues?country=Mexico (docs/api-samples/leagues-mexico.json). */
export type ApiLeaguesResponse = ApiFootballEnvelope<
  ApiLeaguesParams,
  ApiLeagueItem
>;

export interface ApiLeaguesParams {
  country?: string;
  id?: string;
  season?: string;
  current?: string;
}

export interface ApiLeagueItem {
  league: ApiLeague;
  country: ApiCountry;
  seasons: ApiSeason[];
}

export interface ApiLeague {
  /** Liga MX = 262. */
  id: number;
  name: string;
  type: 'League' | 'Cup';
  logo: string;
}

export interface ApiCountry {
  name: string;
  code: string;
  flag: string;
}

export interface ApiSeason {
  /** Año de inicio: Apertura 2024 y Clausura 2025 forman la temporada 2024. */
  year: number;
  /** Fecha YYYY-MM-DD. */
  start: string;
  /** Fecha YYYY-MM-DD. */
  end: string;
  current: boolean;
  coverage: ApiSeasonCoverage;
}

/** Qué datos ofrece la API en esa temporada. Conviene revisarlo antes de pedir un endpoint. */
export interface ApiSeasonCoverage {
  fixtures: {
    events: boolean;
    lineups: boolean;
    statistics_fixtures: boolean;
    statistics_players: boolean;
  };
  standings: boolean;
  players: boolean;
  top_scorers: boolean;
  top_assists: boolean;
  top_cards: boolean;
  injuries: boolean;
  predictions: boolean;
  odds: boolean;
}
