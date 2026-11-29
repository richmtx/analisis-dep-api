/**
 * Tablas de posiciones de GET /standings?league=&season=.
 *
 * Forma (confirmada con la API el 2026-11-29): response[0].league.standings es
 * una lista de grupos y cada grupo una lista de filas. Las ligas europeas traen
 * un grupo ("Premier League"); Liga MX trae uno por torneo ("Liga MX: Apertura",
 * y "Liga MX: Clausura" cuando ya empezó).
 */

export interface ApiStandingsRecord {
  played: number | null;
  win: number | null;
  draw: number | null;
  lose: number | null;
  goals: { for: number | null; against: number | null };
}

export interface ApiStandingsRow {
  rank: number;
  team: { id: number; name: string; logo?: string | null };
  points: number;
  goalsDiff: number;
  group: string;
  form: string | null;
  status?: string | null;
  description: string | null;
  all: ApiStandingsRecord;
  home: ApiStandingsRecord;
  away: ApiStandingsRecord;
  update?: string;
}

/** GET /standings */
export interface ApiStandingsResponse {
  errors: unknown;
  response: {
    league: {
      id: number;
      season: number;
      standings: ApiStandingsRow[][];
    };
  }[];
}

export interface StandingsRecord {
  played: number;
  win: number;
  draw: number;
  lose: number;
  goalsFor: number;
  goalsAgainst: number;
}

export interface StandingsRow {
  rank: number;
  teamApiId: number;
  teamName: string;
  points: number;
  goalsDiff: number;
  /** Últimos resultados en inglés, el más reciente al final ("WDWWL"). */
  form: string | null;
  /** Lo que da esa posición ("Promotion - Champions League…"). */
  description: string | null;
  all: StandingsRecord;
  home: StandingsRecord;
  away: StandingsRecord;
}

export interface StandingsGroup {
  name: string;
  rows: StandingsRow[];
}

const record = (r: ApiStandingsRecord | undefined): StandingsRecord => ({
  played: r?.played ?? 0,
  win: r?.win ?? 0,
  draw: r?.draw ?? 0,
  lose: r?.lose ?? 0,
  goalsFor: r?.goals?.for ?? 0,
  goalsAgainst: r?.goals?.against ?? 0,
});

/** Convierte la respuesta a grupos con sus filas ordenadas por posición. */
export function parseStandings(res: ApiStandingsResponse): StandingsGroup[] {
  const groups = res.response[0]?.league.standings ?? [];
  return groups
    .filter((g) => g.length)
    .map((g) => ({
      name: g[0].group,
      rows: g
        .map((r) => ({
          rank: r.rank,
          teamApiId: r.team.id,
          teamName: r.team.name,
          points: r.points,
          goalsDiff: r.goalsDiff,
          form: r.form || null,
          description: r.description || null,
          all: record(r.all),
          home: record(r.home),
          away: record(r.away),
        }))
        .sort((a, b) => a.rank - b.rank),
    }));
}

/**
 * Grupo que corresponde a un partido: el que tiene a ambos equipos; si son
 * varios (Liga MX con Apertura y Clausura), el de la fase de la ronda
 * ("Clausura - 12" → el grupo cuyo nombre dice Clausura); si no se distingue, el
 * último. null si ningún grupo tiene a los dos.
 */
export function selectStandingsGroup(
  groups: readonly StandingsGroup[],
  round: string,
  homeApiId: number,
  awayApiId: number,
): StandingsGroup | null {
  const withBoth = groups.filter(
    (g) =>
      g.rows.some((r) => r.teamApiId === homeApiId) &&
      g.rows.some((r) => r.teamApiId === awayApiId),
  );
  if (withBoth.length <= 1) return withBoth[0] ?? null;
  const phase = round.split(' - ')[0].trim().toLowerCase();
  return (
    withBoth.find((g) => phase && g.name.toLowerCase().includes(phase)) ??
    withBoth[withBoth.length - 1]
  );
}

export interface StandingsTableRow {
  rank: number;
  team: { id: number | null; apiFootballId: number; name: string };
  points: number;
  played: number;
  win: number;
  draw: number;
  lose: number;
  goalsFor: number;
  goalsAgainst: number;
  goalsDiff: number;
  form: string | null;
  description: string | null;
  /** home / away si es uno de los equipos del partido. */
  highlight: 'home' | 'away' | null;
}

/**
 * Filas para mostrar, marcando a los dos equipos del partido. `teamIdOf`
 * traduce el id de API-Football al id interno (teams.id).
 */
export function buildStandingsTable(
  group: StandingsGroup,
  homeApiId: number,
  awayApiId: number,
  teamIdOf: ReadonlyMap<number, number>,
): StandingsTableRow[] {
  return group.rows.map((r) => ({
    rank: r.rank,
    team: {
      id: teamIdOf.get(r.teamApiId) ?? null,
      apiFootballId: r.teamApiId,
      name: r.teamName,
    },
    points: r.points,
    played: r.all.played,
    win: r.all.win,
    draw: r.all.draw,
    lose: r.all.lose,
    goalsFor: r.all.goalsFor,
    goalsAgainst: r.all.goalsAgainst,
    goalsDiff: r.goalsDiff,
    form: r.form,
    description: r.description,
    highlight:
      r.teamApiId === homeApiId
        ? 'home'
        : r.teamApiId === awayApiId
          ? 'away'
          : null,
  }));
}

/** ¿Toca volver a descargar? Nunca descargada o con más de `maxAgeHours`. */
export function standingsAreStale(
  fetchedAt: Date | null,
  maxAgeHours: number,
  now: Date,
): boolean {
  return (
    !fetchedAt || now.getTime() - fetchedAt.getTime() >= maxAgeHours * 3_600_000
  );
}
