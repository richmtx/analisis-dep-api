export const MEXICO_TZ = 'America/Mexico_City';

/**
 * Rango UTC [inicio, fin) que corresponde a un día completo en la zona indicada.
 * Usa Intl en vez de un offset fijo porque México tuvo horario de verano hasta octubre de 2022.
 */
export function utcRangeForLocalDay(
  date: string,
  timeZone: string,
): { start: Date; end: Date } {
  const [y, m, d] = date.split('-').map(Number);
  return {
    start: localMidnightToUtc(y, m, d, timeZone),
    end: localMidnightToUtc(y, m, d + 1, timeZone),
  };
}

/** YYYY-MM-DD del día local de `at` en la zona dada. */
export function localDateOf(at: Date, timeZone: string): string {
  // en-CA da el formato YYYY-MM-DD.
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(at);
}

function localMidnightToUtc(
  y: number,
  m: number,
  d: number,
  timeZone: string,
): Date {
  const asUtc = Date.UTC(y, m - 1, d);
  let ts = asUtc - offsetMs(asUtc, timeZone);
  // Si el offset cambia justo en ese intervalo (cambio de horario), se recalcula.
  const corrected = asUtc - offsetMs(ts, timeZone);
  if (corrected !== ts) ts = corrected;
  return new Date(ts);
}

/** Diferencia (hora local − UTC) en milisegundos en el instante dado. */
function offsetMs(ts: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(ts);
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((p) => p.type === type)?.value);
  const local = Date.UTC(
    get('year'),
    get('month') - 1,
    get('day'),
    get('hour'),
    get('minute'),
    get('second'),
  );
  return local - Math.floor(ts / 1000) * 1000;
}
