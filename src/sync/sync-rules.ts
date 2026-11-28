import { isNotStarted } from '../football/fixture-status';

const HOUR_MS = 3_600_000;

/** Lo que se necesita saber de un partido para decidir si toca predecirlo. */
export interface UpcomingCandidate {
  statusShort: string;
  kickoffAt: Date;
}

/** Rango [from, to] de inicio de partido que cubren las predicciones previas. */
export function upcomingWindow(
  now: Date,
  windowHours: number,
): { from: Date; to: Date } {
  return { from: now, to: new Date(now.getTime() + windowHours * HOUR_MS) };
}

/**
 * Partidos sin empezar (NS o TBD) cuyo inicio cae después de `now` y a lo más
 * `windowHours` horas después. Los que ya debieron empezar no entran: una
 * predicción pedida después del inicio ya no es previa.
 */
export function selectUpcomingFixtures<T extends UpcomingCandidate>(
  fixtures: readonly T[],
  now: Date,
  windowHours: number,
): T[] {
  const { from, to } = upcomingWindow(now, windowHours);
  return fixtures.filter(
    (f) =>
      isNotStarted(f.statusShort) &&
      f.kickoffAt.getTime() > from.getTime() &&
      f.kickoffAt.getTime() <= to.getTime(),
  );
}

export type QuotaDecision =
  { allowed: true } | { allowed: false; reason: string };

/** Corre solo si quedan al menos `minRemaining` solicitudes del día. */
export function checkQuota(
  remaining: number,
  minRemaining: number,
): QuotaDecision {
  if (remaining >= minRemaining) return { allowed: true };
  return {
    allowed: false,
    reason: `Quedan ${remaining} solicitudes de API-Football hoy; el mínimo para sincronizar es ${minRemaining}.`,
  };
}

/**
 * Milisegundos hasta la siguiente corrida: un intervalo después de la última
 * exitosa, o 0 si nunca hubo una o ya pasó el intervalo (p. ej. la computadora
 * estuvo apagada).
 */
export function delayUntilNextRun(
  lastSuccessAt: Date | null,
  intervalMs: number,
  now: Date,
): number {
  if (!lastSuccessAt) return 0;
  return Math.max(0, lastSuccessAt.getTime() + intervalMs - now.getTime());
}

export type LockResult<T> = { ran: true; value: T } | { ran: false };

/**
 * Candado de una sola tarea: mientras `run` no termine, cualquier otra llamada
 * regresa { ran: false } sin ejecutar nada.
 */
export class TaskLock {
  private running = false;
  private startedAt: Date | null = null;

  get isRunning(): boolean {
    return this.running;
  }

  get runningSince(): Date | null {
    return this.startedAt;
  }

  async run<T>(fn: () => Promise<T>): Promise<LockResult<T>> {
    if (this.running) return { ran: false };
    this.running = true;
    this.startedAt = new Date();
    try {
      return { ran: true, value: await fn() };
    } finally {
      this.running = false;
      this.startedAt = null;
    }
  }
}
