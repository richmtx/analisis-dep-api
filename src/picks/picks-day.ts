import {
  MEXICO_TZ,
  localDateOf,
  utcRangeForLocalDay,
} from '../football/timezone.util';

export interface PicksDay {
  /** YYYY-MM-DD en hora de México. */
  date: string;
  timeZone: string;
  /** [start, end) en UTC. */
  start: Date;
  end: Date;
}

/**
 * Día de /api/picks: la fecha se interpreta en hora de México
 * (America/Mexico_City), no en UTC. Sin fecha, hoy en México.
 */
export function picksDay(date: string | undefined, now = new Date()): PicksDay {
  const d = date ?? localDateOf(now, MEXICO_TZ);
  const { start, end } = utcRangeForLocalDay(d, MEXICO_TZ);
  return { date: d, timeZone: MEXICO_TZ, start, end };
}

/** ¿El partido empieza dentro del día (hora de México)? */
export function isInPicksDay(kickoffAt: Date, day: PicksDay): boolean {
  const t = kickoffAt.getTime();
  return t >= day.start.getTime() && t < day.end.getTime();
}
