import { ApiFootballEnvelope, ApiHomeAway, ApiTeamRef } from './common.model';

/** GET /fixtures?league=262&season=2024 (docs/api-samples/fixtures-262-2024.json). */
export type ApiFixturesResponse = ApiFootballEnvelope<
  ApiFixturesParams,
  ApiFixtureItem
>;

export interface ApiFixturesParams {
  league?: string;
  season?: string;
  id?: string;
  date?: string;
  from?: string;
  to?: string;
  team?: string;
  timezone?: string;
}

export interface ApiFixtureItem {
  fixture: ApiFixture;
  league: ApiFixtureLeague;
  teams: ApiHomeAway<ApiFixtureTeam>;
  /** Goles al momento (o finales). null en partidos no iniciados. */
  goals: ApiHomeAway;
  score: ApiFixtureScore;
}

/*
 * La muestra solo trae partidos terminados. Los campos marcados "null antes del inicio"
 * siempre vienen con valor en ella, pero la API los devuelve null en partidos programados.
 */
export interface ApiFixture {
  id: number;
  /** null antes del inicio si aún no se designa árbitro. */
  referee: string | null;
  /** Zona de `date`. Sin el parámetro `timezone` siempre es "UTC". */
  timezone: string;
  /** ISO 8601 en UTC, por ejemplo "2025-05-26T01:00:00+00:00". Se muestra en America/Mexico_City. */
  date: string;
  /** Segundos Unix del inicio. */
  timestamp: number;
  /** Segundos Unix del inicio de cada tiempo. null antes del inicio. */
  periods: { first: number | null; second: number | null };
  venue: ApiFixtureVenue;
  status: ApiFixtureStatus;
}

export interface ApiFixtureVenue {
  /** Puede venir null aunque haya nombre (pasa con Estadio Universitario, Olímpico Universitario y León). */
  id: number | null;
  name: string | null;
  city: string | null;
}

/**
 * Códigos de estado. La muestra solo trae FT y PEN; el resto son los documentados
 * para partidos programados, en vivo, suspendidos o cancelados.
 */
export type ApiFixtureStatusShort =
  | 'TBD'
  | 'NS'
  | '1H'
  | 'HT'
  | '2H'
  | 'ET'
  | 'BT'
  | 'P'
  | 'SUSP'
  | 'INT'
  | 'LIVE'
  | 'FT'
  | 'AET'
  | 'PEN'
  | 'PST'
  | 'CANC'
  | 'ABD'
  | 'AWD'
  | 'WO';

export interface ApiFixtureStatus {
  long: string;
  short: ApiFixtureStatusShort;
  /** Minuto jugado. null antes del inicio. */
  elapsed: number | null;
  /** Minutos de compensación. */
  extra: number | null;
}

export interface ApiFixtureLeague {
  id: number;
  name: string;
  country: string;
  logo: string;
  flag: string;
  season: number;
  /**
   * Texto libre: "Apertura - 1", "Clausura - Quarter-finals", "Apertura - Reclasificación".
   * La misma ronda aparece con y sin acento ("Clausura - Reclasificacion").
   */
  round: string;
  standings: boolean;
}

export interface ApiFixtureTeam extends ApiTeamRef {
  /** true si ganó, false si perdió, null si empató o no ha terminado. En PEN refleja la tanda de penales. */
  winner: boolean | null;
}

export interface ApiFixtureScore {
  halftime: ApiHomeAway;
  fulltime: ApiHomeAway;
  extratime: ApiHomeAway;
  penalty: ApiHomeAway;
}
