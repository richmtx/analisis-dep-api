/**
 * Reglas de la tarea live: qué partidos vigilar, cuándo consultar la API y cómo
 * aplicar lo que responde a la fila de fixtures.
 */
import type { ApiFixtureItem } from '../api-football/models';
import {
  LIVE_STATUSES,
  NOT_STARTED_STATUSES,
  isFinished,
} from '../football/fixture-status';

const MINUTE_MS = 60_000;
const HOUR_MS = 3_600_000;

const LIVE = new Set<string>(LIVE_STATUSES);
const NOT_STARTED = new Set<string>(NOT_STARTED_STATUSES);

export function isLiveStatus(statusShort: string): boolean {
  return LIVE.has(statusShort);
}

/** Lo que se necesita de un partido para decidir si se vigila. */
export interface WatchCandidate {
  id: number;
  apiFootballId: number;
  statusShort: string;
  kickoffAt: Date;
}

/**
 * Partidos a vigilar en este momento:
 * - en juego (1H, HT, 2H, ET, BT, P, INT, LIVE), y
 * - sin empezar (NS, TBD) desde `leadMinutes` antes del inicio.
 * Se ignora lo que empezó hace más de `staleHours`: si la API no lo ha cerrado,
 * la sincronización de partidos lo corrige y así no se gastan solicitudes de
 * más con un dato viejo.
 */
export function liveWatchList<T extends WatchCandidate>(
  candidates: readonly T[],
  now: Date,
  leadMinutes: number,
  staleHours: number,
): T[] {
  const t = now.getTime();
  return candidates.filter((f) => {
    const kickoff = f.kickoffAt.getTime();
    if (kickoff < t - staleHours * HOUR_MS) return false;
    if (isLiveStatus(f.statusShort)) return true;
    return (
      NOT_STARTED.has(f.statusShort) && kickoff - leadMinutes * MINUTE_MS <= t
    );
  });
}

/** ¿Hay que consultar la API? Solo si hay algo que vigilar. */
export function shouldPollLive(watch: readonly WatchCandidate[]): boolean {
  return watch.length > 0;
}

/**
 * Partidos que estaban en juego y ya no vienen en /fixtures?live: casi siempre
 * porque terminaron (o se suspendieron). Se piden por id una última vez.
 */
export function missingFromFeed(
  watch: readonly WatchCandidate[],
  feedApiIds: ReadonlySet<number>,
): WatchCandidate[] {
  return watch.filter(
    (f) => isLiveStatus(f.statusShort) && !feedApiIds.has(f.apiFootballId),
  );
}

/** Columnas de fixtures que actualiza la tarea live. */
export interface FixtureLiveState {
  statusShort: string;
  elapsed: number | null;
  elapsedExtra: number | null;
  homeGoals: number | null;
  awayGoals: number | null;
  halftimeHome: number | null;
  halftimeAway: number | null;
  fulltimeHome: number | null;
  fulltimeAway: number | null;
  extratimeHome: number | null;
  extratimeAway: number | null;
  penaltyHome: number | null;
  penaltyAway: number | null;
}

export interface LiveUpdate {
  /** Valores nuevos (todas las columnas de FixtureLiveState). */
  state: FixtureLiveState;
  /** Columnas que cambiaron. */
  changed: (keyof FixtureLiveState)[];
  /** true si en esta actualización pasó a terminado (FT, AET, PEN). */
  justFinished: boolean;
}

/** Estado de un partido según la respuesta de la API, comparado con el guardado. */
export function liveUpdate(
  current: FixtureLiveState,
  item: ApiFixtureItem,
): LiveUpdate {
  const { status } = item.fixture;
  const { score, goals } = item;
  const state: FixtureLiveState = {
    statusShort: status.short,
    elapsed: status.elapsed ?? null,
    elapsedExtra: status.extra ?? null,
    homeGoals: goals.home,
    awayGoals: goals.away,
    halftimeHome: score.halftime.home,
    halftimeAway: score.halftime.away,
    fulltimeHome: score.fulltime.home,
    fulltimeAway: score.fulltime.away,
    extratimeHome: score.extratime.home,
    extratimeAway: score.extratime.away,
    penaltyHome: score.penalty.home,
    penaltyAway: score.penalty.away,
  };
  const changed = (Object.keys(state) as (keyof FixtureLiveState)[]).filter(
    (k) => state[k] !== current[k],
  );
  return {
    state,
    changed,
    justFinished:
      isFinished(state.statusShort) && !isFinished(current.statusShort),
  };
}

/** Columnas que solo dicen en qué minuto va el partido. */
const MINUTE_FIELDS: ReadonlySet<keyof FixtureLiveState> = new Set([
  'elapsed',
  'elapsedExtra',
]);

/**
 * ¿El cambio es de estado o de marcador? El minuto cambia en cada consulta: se
 * guarda, pero no cuenta como cambio para registrar en sync_runs.
 */
export function isMeaningfulChange(
  changed: readonly (keyof FixtureLiveState)[],
): boolean {
  return changed.some((k) => !MINUTE_FIELDS.has(k));
}

/** Partido próximo y cómo van sus alineaciones. */
export interface LineupCandidate {
  statusShort: string;
  kickoffAt: Date;
  /** Alineaciones guardadas (una por equipo). */
  lineups: number;
  /** Última vez que la tarea live pidió sus detalles; null si nunca. */
  lastCheckAt: Date | null;
}

/**
 * ¿Toca buscar las alineaciones de este partido? Solo si no ha empezado, faltan
 * a lo más `leadMinutes` para el inicio (o ya pasó la hora y sigue sin empezar,
 * dentro de `staleHours`), todavía no están las dos alineaciones y la última
 * búsqueda fue hace `everyMinutes` o más.
 */
export function lineupCheckDue(
  c: LineupCandidate,
  now: Date,
  leadMinutes: number,
  everyMinutes: number,
  staleHours: number,
): boolean {
  const t = now.getTime();
  const kickoff = c.kickoffAt.getTime();
  if (!NOT_STARTED.has(c.statusShort)) return false;
  if (kickoff - leadMinutes * MINUTE_MS > t) return false;
  if (kickoff < t - staleHours * HOUR_MS) return false;
  if (c.lineups >= 2) return false;
  return (
    !c.lastCheckAt || t - c.lastCheckAt.getTime() >= everyMinutes * MINUTE_MS
  );
}

/**
 * final: terminado (o suspendido/adjudicado) con la descarga definitiva hecha.
 * partial: en juego, o terminado mientras llega la descarga definitiva.
 * pre_match: todavía no empieza (como mucho, alineaciones publicadas).
 */
export type MatchDataStatus = 'final' | 'partial' | 'pre_match';

export function matchDataStatus(
  statusShort: string,
  detailsFetchedAt: Date | null,
  liveDetailsAt: Date | null,
): { status: MatchDataStatus; updatedAt: Date | null } {
  if (NOT_STARTED.has(statusShort)) {
    return { status: 'pre_match', updatedAt: liveDetailsAt };
  }
  if (!isLiveStatus(statusShort) && detailsFetchedAt) {
    return { status: 'final', updatedAt: detailsFetchedAt };
  }
  const times = [detailsFetchedAt, liveDetailsAt].filter(
    (d): d is Date => d !== null,
  );
  return {
    status: 'partial',
    updatedAt: times.length
      ? new Date(Math.max(...times.map((d) => d.getTime())))
      : null,
  };
}
