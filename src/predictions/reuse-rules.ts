import { isFinished, isNotStarted } from '../football/fixture-status';

/** Lo que las reglas necesitan saber del partido. */
export interface FixtureState {
  statusShort: string;
  kickoffAt: Date;
}

/**
 * ¿Se puede usar la predicción guardada en vez de pedirla otra vez?
 *
 * - Partido terminado: siempre.
 * - Cualquier otro (sin empezar, en juego, aplazado…): solo si desde que se
 *   calculó no se guardó ningún resultado nuevo de su liga.
 *
 * `latestResultAt` es el updated_at más reciente de los partidos terminados de
 * la liga (null si no hay). Un resultado con la misma marca de tiempo que
 * `computedAt` cuenta como nuevo: a lo más causa una predicción de más, nunca
 * una de menos.
 */
export function canReuseSaved(
  fixture: FixtureState,
  computedAt: Date,
  latestResultAt: Date | null,
): boolean {
  if (isFinished(fixture.statusShort)) return true;
  if (!latestResultAt) return true;
  return latestResultAt.getTime() < computedAt.getTime();
}

/**
 * ¿La predicción pedida en `computedAt` se hizo antes del inicio del partido?
 * Esas son las que van a la bitácora de pronósticos (pre_match_predictions).
 */
export function isPreMatch(fixture: FixtureState, computedAt: Date): boolean {
  return (
    isNotStarted(fixture.statusShort) &&
    computedAt.getTime() < fixture.kickoffAt.getTime()
  );
}
