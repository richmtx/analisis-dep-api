import type {
  StandingsGroup,
  StandingsRow,
} from '../standings/standings-parser';

/** "Club León" → "leon"; "CF Pachuca" → "pachuca". */
export function normalizeTeamName(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, ' ')
    .split(/\s+/)
    .filter((w) => w && !['club', 'fc', 'cf', 'cd', 'de'].includes(w))
    .join(' ');
}

/**
 * Fila del equipo en un grupo: por id de API-Football y, si ninguna fila lo
 * trae, por nombre entre las filas sin id (API-Football a veces manda
 * team.id = null, p. ej. "Club Leon" en Liga MX 2026).
 */
export function rowOf(
  group: StandingsGroup,
  team: { apiFootballId: number; name: string },
): StandingsRow | null {
  const byId = group.rows.find((r) => r.teamApiId === team.apiFootballId);
  if (byId) return byId;
  const name = normalizeTeamName(team.name);
  return (
    group.rows.find(
      (r) =>
        (r.teamApiId === null || r.teamApiId === undefined) &&
        normalizeTeamName(r.teamName) === name,
    ) ?? null
  );
}

/**
 * Grupo y fila del equipo. Si está en varios grupos (Liga MX con Apertura y
 * Clausura), el de la fase de `round` ("Clausura - 12" → Clausura); si no se
 * distingue, el último (como selectStandingsGroup).
 */
export function standingFor(
  groups: readonly StandingsGroup[],
  round: string,
  team: { apiFootballId: number; name: string },
): { group: StandingsGroup; row: StandingsRow } | null {
  const found = groups
    .map((group) => ({ group, row: rowOf(group, team) }))
    .filter((x): x is { group: StandingsGroup; row: StandingsRow } => !!x.row);
  if (found.length <= 1) return found[0] ?? null;
  const phase = round.split(' - ')[0].trim().toLowerCase();
  return (
    found.find((x) => phase && x.group.name.toLowerCase().includes(phase)) ??
    found[found.length - 1]
  );
}
