/** Estados de partido terminado en API-Football. */
export const FINISHED_STATUSES = ['FT', 'AET', 'PEN'] as const;

/** Estados de partido que no ha empezado: NS = sin iniciar, TBD = hora por definir. */
export const NOT_STARTED_STATUSES = ['NS', 'TBD'] as const;

export function isFinished(statusShort: string): boolean {
  return (FINISHED_STATUSES as readonly string[]).includes(statusShort);
}

export function isNotStarted(statusShort: string): boolean {
  return (NOT_STARTED_STATUSES as readonly string[]).includes(statusShort);
}
