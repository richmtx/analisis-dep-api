import type { MetricsGroup } from './journal-metrics';

/** Secciones de la bitácora en la interfaz. */
export const JOURNAL_GROUPS = ['upcoming', 'finished'] as const;
export type JournalGroup = (typeof JOURNAL_GROUPS)[number];

/** Lo que se necesita de un pronóstico para agruparlo y ordenarlo. */
export interface GroupableEntry {
  fixtureId: string;
  /** ISO 8601 en UTC (se compara como texto). */
  kickoffAt: string;
  metricsGroup: MetricsGroup;
  status: { code: string };
}

const byId = (a: GroupableEntry, b: GroupableEntry) =>
  Number(a.fixtureId) - Number(b.fixtureId);

/** Del partido más reciente al más antiguo (empate: fixtureId descendente). */
export function newestFirst(a: GroupableEntry, b: GroupableEntry): number {
  return b.kickoffAt.localeCompare(a.kickoffAt) || byId(b, a);
}

/**
 * Pronósticos de una sección, ya ordenados:
 * - upcoming: solo pendientes, del más próximo al más lejano (empate: fixtureId
 *   ascendente). Los aplazados (PST) van al final, aunque su fecha ya haya pasado.
 * - finished: terminados y excluidos (ABD, AWD…), del más reciente al más antiguo.
 * - sin grupo: todos, del más reciente al más antiguo.
 */
export function selectGroup<T extends GroupableEntry>(
  entries: readonly T[],
  group?: JournalGroup,
): T[] {
  if (group === 'upcoming') {
    const postponed = (e: T) => (e.status.code === 'PST' ? 1 : 0);
    return entries
      .filter((e) => e.metricsGroup === 'pending')
      .sort(
        (a, b) =>
          postponed(a) - postponed(b) ||
          a.kickoffAt.localeCompare(b.kickoffAt) ||
          byId(a, b),
      );
  }
  if (group === 'finished') {
    return entries
      .filter((e) => e.metricsGroup !== 'pending')
      .sort(newestFirst);
  }
  return [...entries].sort(newestFirst);
}
