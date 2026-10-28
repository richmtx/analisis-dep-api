/** Resultado de un partido pasado: W = ganó, D = empató, L = perdió. */
export type FormResult = 'W' | 'D' | 'L';

/** Estados de partido terminado en API-Football. */
export const FINISHED_STATUSES = ['FT', 'AET', 'PEN'] as const;

export const FORM_LENGTH = 5;

/** Datos de un partido que se usan para calcular la forma. */
export interface FormMatch {
  kickoffAt: Date;
  statusShort: string;
  homeTeamId: number;
  awayTeamId: number;
  /** Goles al final del tiempo regular (score.fulltime). */
  fulltimeHome: number | null;
  fulltimeAway: number | null;
}

/**
 * Últimos `limit` partidos terminados del equipo antes de `before`, del más antiguo
 * al más reciente.
 *
 * Se usa el marcador del tiempo regular y no teams.*.winner: un partido que se
 * definió en penales (o en tiempo extra) cuenta como empate, igual que en el modelo.
 */
export function recentForm(
  teamId: number,
  matches: FormMatch[],
  before: Date,
  limit = FORM_LENGTH,
): FormResult[] {
  return matches
    .filter(
      (m) =>
        (m.homeTeamId === teamId || m.awayTeamId === teamId) &&
        m.kickoffAt.getTime() < before.getTime() &&
        (FINISHED_STATUSES as readonly string[]).includes(m.statusShort) &&
        m.fulltimeHome !== null &&
        m.fulltimeAway !== null,
    )
    .sort((a, b) => b.kickoffAt.getTime() - a.kickoffAt.getTime())
    .slice(0, limit)
    .reverse()
    .map((m) => resultFor(teamId, m));
}

function resultFor(teamId: number, m: FormMatch): FormResult {
  const own = m.homeTeamId === teamId ? m.fulltimeHome! : m.fulltimeAway!;
  const rival = m.homeTeamId === teamId ? m.fulltimeAway! : m.fulltimeHome!;
  if (own > rival) return 'W';
  if (own < rival) return 'L';
  return 'D';
}
