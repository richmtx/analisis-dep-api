/**
 * Reglas de la bitácora 1X2 (pre_match_predictions) con varias capturas por
 * partido: cuándo guardar una captura nueva y cuál cuenta.
 *
 * - Se agrega una captura por partido solo si cambió algo respecto a la última
 *   (probabilidades 1X2 o model_version). Nunca se modifica ni se borra una.
 * - Cuenta la última captura hecha antes del inicio vigente del partido. Los
 *   partidos con una sola captura (todos los anteriores a este cambio) quedan
 *   igual.
 */

/** Diferencias menores no cuentan como cambio (ruido de punto flotante). */
const SAME_PROBABILITY = 1e-9;

export interface PreMatchCaptureState {
  /** Cuándo calculó el modelo la predicción (pre_match_predictions.computed_at). */
  computedAt: Date;
  modelVersion: string;
  home: number;
  draw: number;
  away: number;
}

/** ¿Mismas probabilidades 1X2 y mismo model_version? */
export function samePreMatchCapture(
  a: Omit<PreMatchCaptureState, 'computedAt'>,
  b: Omit<PreMatchCaptureState, 'computedAt'>,
): boolean {
  return (
    a.modelVersion === b.modelVersion &&
    (['home', 'draw', 'away'] as const).every(
      (k) => Math.abs(a[k] - b[k]) <= SAME_PROBABILITY,
    )
  );
}

/**
 * ¿Hay que guardar `fresh` como captura nueva del partido? Sí si no tiene
 * ninguna, o si la última es anterior y distinta. Una predicción calculada en
 * el mismo instante o antes que la última captura no entra (sería una captura
 * retroactiva o repetida).
 */
export function shouldCapturePreMatch(
  latest: PreMatchCaptureState | undefined,
  fresh: PreMatchCaptureState,
): boolean {
  if (!latest) return true;
  if (latest.computedAt.getTime() >= fresh.computedAt.getTime()) return false;
  return !samePreMatchCapture(latest, fresh);
}

/**
 * La captura que cuenta de cada partido: la última hecha estrictamente antes de
 * su inicio (kickoffAt, la hora vigente del partido). Los partidos sin captura
 * antes del inicio no aparecen. Conserva el orden de la primera aparición.
 */
export function latestPreMatchCaptures<
  T extends { fixtureId: number; computedAt: Date; kickoffAt: Date },
>(rows: readonly T[]): T[] {
  const best = new Map<number, T>();
  for (const r of rows) {
    if (r.computedAt.getTime() >= r.kickoffAt.getTime()) continue;
    const b = best.get(r.fixtureId);
    if (!b || r.computedAt.getTime() > b.computedAt.getTime()) {
      best.set(r.fixtureId, r);
    }
  }
  return [...best.values()];
}

/**
 * Condición SQL: la fila `p` de pre_match_predictions es la última captura de
 * su partido antes del inicio vigente (`f` es fixtures). Usa el índice único
 * (fixture_id, computed_at), que además impide empates.
 */
export function latestPreMatchSql(p = 'p', f = 'f'): string {
  return `${p}.computed_at < ${f}.kickoff_at AND ${p}.computed_at = (
    SELECT MAX(pl.computed_at) FROM pre_match_predictions pl
    WHERE pl.fixture_id = ${p}.fixture_id AND pl.computed_at < ${f}.kickoff_at)`;
}
