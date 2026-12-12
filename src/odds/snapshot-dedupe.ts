/** Lo que define una cotización: quién la dio, los tres momios y cuándo la actualizó. */
export interface QuoteRef {
  oddsEventId: string;
  bookmaker: string;
  homeOdds: number;
  drawOdds: number;
  awayOdds: number;
  bookmakerUpdatedAt: Date | null;
}

/** bookmaker_updated_at se guarda sin milisegundos: se compara al segundo. */
function toSecond(d: Date | null): number | null {
  return d === null ? null : Math.floor(d.getTime() / 1000);
}

/** ¿La captura nueva repite tal cual la última guardada del mismo evento? */
export function isSameQuote(prev: QuoteRef, next: QuoteRef): boolean {
  return (
    prev.oddsEventId === next.oddsEventId &&
    prev.bookmaker === next.bookmaker &&
    prev.homeOdds === next.homeOdds &&
    prev.drawOdds === next.drawOdds &&
    prev.awayOdds === next.awayOdds &&
    toSecond(prev.bookmakerUpdatedAt) === toSecond(next.bookmakerUpdatedAt)
  );
}

/**
 * Separa las capturas nuevas de las que repiten la última guardada de su evento
 * (p. ej. la tarea corrió dos veces el mismo día sin que cambiaran los momios).
 * Dentro de una misma captura, un evento repetido también cuenta como repetido.
 */
export function dropUnchanged<T extends QuoteRef>(
  rows: readonly T[],
  latestByEvent: ReadonlyMap<string, QuoteRef>,
): { fresh: T[]; unchanged: T[] } {
  const fresh: T[] = [];
  const unchanged: T[] = [];
  const seen = new Set<string>();
  for (const row of rows) {
    const prev = latestByEvent.get(row.oddsEventId);
    if (seen.has(row.oddsEventId) || (prev && isSameQuote(prev, row))) {
      unchanged.push(row);
    } else {
      fresh.push(row);
      seen.add(row.oddsEventId);
    }
  }
  return { fresh, unchanged };
}
