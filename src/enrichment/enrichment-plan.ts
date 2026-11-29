/** Cálculo de solicitudes y reglas de caché de la descarga de datos extra. */
import { MAX_IDS_PER_REQUEST } from '../api-football/api-football.service';

export interface EnrichmentBacklog {
  /** Partidos terminados de las seis ligas sin estadísticas/alineaciones/eventos. */
  detailsFixtures: number;
  /** Pares equipo-temporada por pedir con /fixtures?team=&season=. */
  teamSeasons: number;
  /** Pares de equipos de partidos próximos sin historial vigente. */
  headToHeadPairs: number;
}

export interface EnrichmentEstimate {
  details: number;
  teamFixtures: number;
  headToHead: number;
  /** Solicitudes a /leagues para competiciones nuevas: no se sabe de antemano; es un tope estimado. */
  competitionLookups: number;
  total: number;
}

/**
 * Solicitudes que gastaría vaciar el pendiente: una por cada 20 partidos, una
 * por equipo-temporada, una por par de equipos, más las /leagues de las
 * competiciones nuevas que aparezcan (estimadas aparte).
 */
export function estimateRequests(
  backlog: EnrichmentBacklog,
  competitionLookups = 0,
): EnrichmentEstimate {
  const details = Math.ceil(backlog.detailsFixtures / MAX_IDS_PER_REQUEST);
  const total =
    details +
    backlog.teamSeasons +
    backlog.headToHeadPairs +
    competitionLookups;
  return {
    details,
    teamFixtures: backlog.teamSeasons,
    headToHead: backlog.headToHeadPairs,
    competitionLookups,
    total,
  };
}

/** Solicitudes que puede gastar la descarga hoy sin tocar la reserva. */
export function availableBudget(
  remainingToday: number,
  reserve: number,
): number {
  return Math.max(0, remainingToday - reserve);
}

/**
 * Lleva la cuenta durante una corrida: solo deja gastar mientras lo gastado más
 * lo que se va a pedir no pase del presupuesto.
 */
export class RequestBudget {
  constructor(private readonly budget: number) {}

  canSpend(spentSoFar: number, next: number): boolean {
    return spentSoFar + next <= this.budget;
  }

  get total(): number {
    return this.budget;
  }
}

/**
 * ¿Hay que volver a pedir el historial entre dos equipos? Sí si nunca se pidió, o
 * si desde entonces se jugó un nuevo enfrentamiento entre ellos.
 */
export function needsHeadToHeadRefresh(
  fetchedAt: Date | null,
  latestMeetingAt: Date | null,
): boolean {
  if (!fetchedAt) return true;
  return (
    latestMeetingAt !== null && latestMeetingAt.getTime() > fetchedAt.getTime()
  );
}

/**
 * ¿Hay que pedir (otra vez) los partidos de un equipo en una temporada? La
 * temporada actual se refresca cada `refreshHours`; las anteriores, una sola vez.
 */
export function needsTeamSeasonFetch(
  fetchedAt: Date | null,
  isCurrentSeason: boolean,
  refreshHours: number,
  now: Date,
): boolean {
  if (!fetchedAt) return true;
  if (!isCurrentSeason) return false;
  return now.getTime() - fetchedAt.getTime() >= refreshHours * 3_600_000;
}
