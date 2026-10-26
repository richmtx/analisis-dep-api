/**
 * Tipos compartidos por las respuestas de API-Football (v3).
 * Describen la respuesta cruda, sin transformar. Las muestras están en docs/api-samples/.
 */

/** Sobre común de todas las respuestas. */
export interface ApiFootballEnvelope<TParams, TItem> {
  /** Endpoint consultado, por ejemplo "fixtures/statistics". */
  get: string;
  /** Parámetros de la consulta, siempre como texto. */
  parameters: TParams;
  /**
   * Arreglo vacío cuando todo salió bien. Con error, la API devuelve un objeto
   * con el motivo, por ejemplo { "token": "..." } o { "rateLimit": "..." }.
   */
  errors: string[] | Record<string, string>;
  results: number;
  paging: ApiPaging;
  response: TItem[];
}

export interface ApiPaging {
  current: number;
  total: number;
}

/** Equipo en su forma corta, como aparece en fixtures, statistics y events. */
export interface ApiTeamRef {
  id: number;
  name: string;
  logo: string;
}

/** Par local/visitante. Por defecto, goles que pueden ser null (no iniciado, sin prórroga, sin penales). */
export interface ApiHomeAway<T = number | null> {
  home: T;
  away: T;
}
