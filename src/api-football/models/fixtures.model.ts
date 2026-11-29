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
  ids?: string;
  live?: string;
  h2h?: string;
  last?: string;
}

export interface ApiFixtureItem {
  fixture: ApiFixture;
  league: ApiFixtureLeague;
  teams: ApiHomeAway<ApiFixtureTeam>;
  /** Goles al momento (o finales). null en partidos no iniciados. */
  goals: ApiHomeAway;
  score: ApiFixtureScore;
  /** Solo con GET /fixtures?ids= (o ?id=). */
  events?: ApiFixtureEvent[];
  lineups?: ApiFixtureLineup[];
  statistics?: ApiFixtureTeamStatistics[];
}

/**
 * Evento del partido. En los cambios (type "subst"), `player` es quien SALE y
 * `assist` quien ENTRA.
 */
export interface ApiFixtureEvent {
  time: { elapsed: number | null; extra: number | null };
  team: { id: number | null; name: string | null };
  player: { id: number | null; name: string | null };
  assist: { id: number | null; name: string | null };
  /** "Goal", "Card", "subst", "Var". */
  type: string;
  /** "Normal Goal", "Penalty", "Own Goal", "Yellow Card", "Substitution 1"… */
  detail: string | null;
  comments: string | null;
}

export interface ApiLineupPlayer {
  player: {
    id: number | null;
    name: string | null;
    number: number | null;
    /** G, D, M, F */
    pos: string | null;
    /** "fila:columna" en la formación; null en suplentes. */
    grid: string | null;
  };
}

export interface ApiFixtureLineup {
  team: { id: number; name: string };
  coach: { id: number | null; name: string | null } | null;
  formation: string | null;
  startXI: ApiLineupPlayer[];
  substitutes: ApiLineupPlayer[];
}

/** Valor de una estadística: número, texto ("37%", "1.23") o null. */
export type ApiStatValue = number | string | null;

export interface ApiFixtureTeamStatistics {
  team: { id: number; name: string };
  /** "Shots on Goal", "Ball Possession", "expected_goals"… */
  statistics: { type: string; value: ApiStatValue }[];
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
