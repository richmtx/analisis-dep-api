/** Competición europea de clubes que el backend guarda pero no pronostica. */
export interface EuropeanCup {
  /** Id de la competición en API-Football. */
  apiFootballId: number;
  /** Nombre en español para mostrar. */
  name: string;
}

/**
 * Champions League, Europa League y Conference League. Solo se guardan: sus
 * partidos (tarea de fixtures) y sus cuotas (tarea de odds) sirven para el
 * estudio de viabilidad del servicio de modelos. No están en el catálogo
 * (SUPPORTED_LEAGUES), así que quedan con is_catalog = 0: no se pronostican, no
 * aparecen en la Cartelera ni en Pronósticos, y las tareas live y enrichment no
 * las tocan.
 *
 * Ids confirmados con GET /leagues?id=... el 2026-12-12.
 */
export const EUROPEAN_CUPS: readonly EuropeanCup[] = [
  { apiFootballId: 2, name: 'Champions League' },
  { apiFootballId: 3, name: 'Europa League' },
  { apiFootballId: 848, name: 'Conference League' },
];

export const EUROPEAN_CUP_IDS: readonly number[] = EUROPEAN_CUPS.map(
  (c) => c.apiFootballId,
);
