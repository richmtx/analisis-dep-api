/**
 * Promedios por partido para la página "Comparativa" (GET /api/compare).
 *
 * Cada partido terminado de la liga en la temporada se ve desde los dos equipos
 * (una fila por equipo). Los promedios del equipo y los de la liga salen de las
 * mismas filas, así que usan exactamente las mismas reglas.
 */

export const LAST_OPTIONS = ['5', '10', 'season'] as const;
export type LastOption = (typeof LAST_OPTIONS)[number];

/** higher: mayor es mejor; lower: menor es mejor; neutral: no se marca. */
export type Direction = 'higher' | 'lower' | 'neutral';

export const MEASURES = [
  { key: 'goalsFor', label: 'Goles a favor', direction: 'higher' },
  { key: 'goalsAgainst', label: 'Goles en contra', direction: 'lower' },
  { key: 'xgFor', label: 'xG a favor', direction: 'higher' },
  { key: 'xgAgainst', label: 'xG en contra', direction: 'lower' },
  { key: 'shots', label: 'Tiros', direction: 'higher' },
  { key: 'shotsOnTarget', label: 'Tiros a puerta', direction: 'higher' },
  { key: 'corners', label: 'Córners', direction: 'higher' },
  { key: 'cards', label: 'Tarjetas (amarillas + rojas)', direction: 'neutral' },
  { key: 'fouls', label: 'Faltas', direction: 'neutral' },
  { key: 'possession', label: 'Posesión (%)', direction: 'neutral' },
] as const satisfies readonly {
  key: string;
  label: string;
  direction: Direction;
}[];

export type MeasureKey = (typeof MEASURES)[number]['key'];

/** Un partido visto desde un equipo. null = no hay dato. */
export interface TeamMatchRow {
  fixtureId: number;
  kickoffAt: Date;
  /** teams.id */
  teamId: number;
  isHome: boolean;
  /** true si el equipo tiene fila en fixture_team_stats para ese partido. */
  hasStats: boolean;
  values: Record<MeasureKey, number | null>;
}

/** Estadísticas guardadas de un equipo en un partido (fixture_team_stats). */
export interface StoredStats {
  shotsTotal: number | null;
  shotsOnGoal: number | null;
  corners: number | null;
  yellowCards: number | null;
  redCards: number | null;
  fouls: number | null;
  possession: number | null;
  expectedGoals: number | null;
}

/** Amarillas + rojas, igual que el modelo y la calificación de mercados; null si falta alguna. */
export function cardsOf(s: StoredStats | null): number | null {
  if (!s || s.yellowCards === null || s.redCards === null) return null;
  return s.yellowCards + s.redCards;
}

/** Las dos filas (local y visitante) de un partido terminado. */
export function rowsForFixture(f: {
  fixtureId: number;
  kickoffAt: Date;
  homeTeamId: number;
  awayTeamId: number;
  homeGoals: number | null;
  awayGoals: number | null;
  homeStats: StoredStats | null;
  awayStats: StoredStats | null;
}): [TeamMatchRow, TeamMatchRow] {
  const side = (isHome: boolean): TeamMatchRow => {
    const own = isHome ? f.homeStats : f.awayStats;
    const other = isHome ? f.awayStats : f.homeStats;
    return {
      fixtureId: f.fixtureId,
      kickoffAt: f.kickoffAt,
      teamId: isHome ? f.homeTeamId : f.awayTeamId,
      isHome,
      hasStats: own !== null,
      values: {
        goalsFor: isHome ? f.homeGoals : f.awayGoals,
        goalsAgainst: isHome ? f.awayGoals : f.homeGoals,
        xgFor: own?.expectedGoals ?? null,
        xgAgainst: other?.expectedGoals ?? null,
        shots: own?.shotsTotal ?? null,
        shotsOnTarget: own?.shotsOnGoal ?? null,
        corners: own?.corners ?? null,
        cards: cardsOf(own),
        fouls: own?.fouls ?? null,
        possession: own?.possession ?? null,
      },
    };
  };
  return [side(true), side(false)];
}

export interface MeasureAverage {
  /** Promedio por partido entre los que tienen el dato. */
  average: number | null;
  /** Partidos que tenían el dato. */
  matches: number;
  /** Promedio por equipo y partido de toda la liga en la temporada (mismo lado: total, local o visitante). */
  leagueAverage: number | null;
}

export interface StatsSplit {
  /** Partidos usados (después del filtro last). */
  matches: number;
  /** De esos, con estadísticas guardadas. */
  withStats: number;
  /** De esos, sin estadísticas guardadas (solo cuentan en goles). */
  withoutStats: number;
  measures: Record<MeasureKey, MeasureAverage>;
}

export interface TeamStats {
  total: StatsSplit;
  home: StatsSplit;
  away: StatsSplit;
}

export type Split = keyof TeamStats;
const SPLITS: Split[] = ['total', 'home', 'away'];

const inSplit = (r: TeamMatchRow, s: Split) =>
  s === 'total' || (s === 'home') === r.isHome;

function averages(
  rows: readonly TeamMatchRow[],
): Record<MeasureKey, { average: number | null; matches: number }> {
  const out = {} as Record<
    MeasureKey,
    { average: number | null; matches: number }
  >;
  for (const { key } of MEASURES) {
    const vals = rows
      .map((r) => r.values[key])
      .filter((v): v is number => v !== null);
    out[key] = {
      average: vals.length
        ? vals.reduce((a, b) => a + b, 0) / vals.length
        : null,
      matches: vals.length,
    };
  }
  return out;
}

/** Del más reciente al más antiguo; en empate de hora, el id mayor primero. */
const newestFirst = (a: TeamMatchRow, b: TeamMatchRow) =>
  b.kickoffAt.getTime() - a.kickoffAt.getTime() || b.fixtureId - a.fixtureId;

export function lastCount(last: LastOption): number | null {
  return last === 'season' ? null : Number(last);
}

/**
 * Promedios de la liga en la temporada (todas las filas), por lado. No dependen
 * del filtro last.
 */
export function leagueAverages(
  leagueRows: readonly TeamMatchRow[],
): Record<Split, Record<MeasureKey, number | null>> {
  const out = {} as Record<Split, Record<MeasureKey, number | null>>;
  for (const s of SPLITS) {
    const avg = averages(leagueRows.filter((r) => inSplit(r, s)));
    out[s] = Object.fromEntries(
      MEASURES.map(({ key }) => [key, avg[key].average]),
    ) as Record<MeasureKey, number | null>;
  }
  return out;
}

/**
 * Promedios de un equipo. total: sus últimos N partidos; home y away: sus
 * últimos N como local y como visitante (con season, todos).
 */
export function teamStats(
  teamId: number,
  leagueRows: readonly TeamMatchRow[],
  last: LastOption,
  league: Record<Split, Record<MeasureKey, number | null>> = leagueAverages(
    leagueRows,
  ),
): TeamStats {
  const n = lastCount(last);
  const own = leagueRows.filter((r) => r.teamId === teamId).sort(newestFirst);
  const out = {} as TeamStats;
  for (const s of SPLITS) {
    const rows = own.filter((r) => inSplit(r, s));
    const used = n === null ? rows : rows.slice(0, n);
    const avg = averages(used);
    const withStats = used.filter((r) => r.hasStats).length;
    out[s] = {
      matches: used.length,
      withStats,
      withoutStats: used.length - withStats,
      measures: Object.fromEntries(
        MEASURES.map(({ key }) => [
          key,
          { ...avg[key], leagueAverage: league[s][key] },
        ]),
      ) as Record<MeasureKey, MeasureAverage>,
    };
  }
  return out;
}

/** teamA, teamB, equal (iguales) o null (neutral o falta un dato). */
export type Better = 'teamA' | 'teamB' | 'equal' | null;

export function better(
  direction: Direction,
  a: number | null,
  b: number | null,
): Better {
  if (direction === 'neutral' || a === null || b === null) return null;
  if (Math.abs(a - b) < 1e-9) return 'equal';
  const aWins = direction === 'higher' ? a > b : a < b;
  return aWins ? 'teamA' : 'teamB';
}

export type Comparison = Record<Split, Record<MeasureKey, Better>>;

/** Qué equipo está mejor en cada medida y lado (total, local, visitante). */
export function compareStats(a: TeamStats, b: TeamStats): Comparison {
  const out = {} as Comparison;
  for (const s of SPLITS) {
    out[s] = Object.fromEntries(
      MEASURES.map(({ key, direction }) => [
        key,
        better(
          direction,
          a[s].measures[key].average,
          b[s].measures[key].average,
        ),
      ]),
    ) as Record<MeasureKey, Better>;
  }
  return out;
}

const RESULT_TEXT = { G: 'Ganó', E: 'Empató', P: 'Perdió' } as const;
export function resultText(code: 'G' | 'E' | 'P'): string {
  return RESULT_TEXT[code];
}
