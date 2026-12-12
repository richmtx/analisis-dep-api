import { Injectable, Logger } from '@nestjs/common';

/**
 * Estados con resultado que cuenta para la tabla: terminado (FT, AET, PEN) y
 * adjudicado por la mesa (AWD, WO). Es la misma regla del simulador del
 * servicio de modelos (PLAYED_STATUSES en analisis_model/scenarios.py).
 */
export const PLAYED_STATUSES = ['FT', 'AET', 'PEN', 'AWD', 'WO'] as const;

export interface FixtureScoreState {
  statusShort: string;
  homeGoals: number | null;
  awayGoals: number | null;
}

/** Jugado para la tabla: estado con resultado y marcador completo. */
export function isPlayed(f: FixtureScoreState): boolean {
  return (
    (PLAYED_STATUSES as readonly string[]).includes(f.statusShort) &&
    f.homeGoals !== null &&
    f.awayGoals !== null
  );
}

/**
 * Hay un resultado nuevo cuando el partido queda jugado y antes no lo estaba
 * (o no existía), o cuando cambia el marcador de un partido ya jugado
 * (corrección o resultado adjudicado).
 */
export function isNewResult(
  before: FixtureScoreState | null | undefined,
  after: FixtureScoreState,
): boolean {
  if (!isPlayed(after)) return false;
  if (!before || !isPlayed(before)) return true;
  return (
    before.homeGoals !== after.homeGoals || before.awayGoals !== after.awayGoals
  );
}

type Listener = (leagueApiId: number) => void;

/**
 * Aviso en memoria de que se guardó un resultado nuevo de una liga (id de
 * API-Football). Lo emiten la ingesta de partidos y la tarea live; lo escuchan
 * las cachés que dependen de los resultados (simulaciones de Escenarios).
 */
@Injectable()
export class FixtureResultEvents {
  private readonly logger = new Logger(FixtureResultEvents.name);
  private readonly listeners = new Set<Listener>();

  /** Devuelve la función para dejar de escuchar. */
  onResultSaved(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  resultSaved(leagueApiId: number): void {
    for (const listener of this.listeners) {
      try {
        listener(leagueApiId);
      } catch (err) {
        this.logger.error(
          `Aviso de resultado nuevo (liga ${leagueApiId}): ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }
  }
}
