/**
 * Forma en todas las competiciones, historial entre equipos y promedios de
 * estadísticas para GET /api/fixtures/:id/analysis.
 *
 * El resultado se decide con los goles del partido (incluye tiempo extra). Un
 * partido definido en penales cuenta como empate; la tanda va aparte.
 */
import { isFinished } from '../football/fixture-status';

/** G = ganó, E = empató, P = perdió (desde el punto de vista del equipo). */
export type ResultCode = 'G' | 'E' | 'P';

export interface TeamRef {
  /** teams.id */
  id: number;
  name: string;
}

/** Lo que se necesita de un partido guardado. */
export interface HistoryMatch {
  fixtureId: number;
  kickoffAt: Date;
  statusShort: string;
  competition: { id: number; name: string };
  home: TeamRef;
  away: TeamRef;
  homeGoals: number | null;
  awayGoals: number | null;
  penaltyHome: number | null;
  penaltyAway: number | null;
}

/** Terminados (FT, AET, PEN) con marcador, estrictamente antes de `before`. */
function playedBefore(matches: readonly HistoryMatch[], before: Date) {
  return matches
    .filter(
      (m) =>
        isFinished(m.statusShort) &&
        m.homeGoals !== null &&
        m.awayGoals !== null &&
        m.kickoffAt.getTime() < before.getTime(),
    )
    .sort(
      (a, b) =>
        b.kickoffAt.getTime() - a.kickoffAt.getTime() ||
        b.fixtureId - a.fixtureId,
    );
}

const penalties = (m: HistoryMatch) =>
  m.penaltyHome !== null && m.penaltyAway !== null
    ? { home: m.penaltyHome, away: m.penaltyAway }
    : null;

export interface AllCompetitionsFormEntry {
  fixtureId: string;
  /** ISO 8601 en UTC. */
  date: string;
  competition: { id: number; name: string };
  opponent: TeamRef;
  /** home = local, away = visitante. */
  venue: 'home' | 'away';
  /** Goles del partido (incluye tiempo extra). */
  score: { home: number; away: number };
  /** Tanda de penales, si la hubo. */
  penalties: { home: number; away: number } | null;
  result: ResultCode;
}

/** Últimos `limit` partidos del equipo antes de `before`, en cualquier competición. */
export function buildAllCompetitionsForm(
  teamId: number,
  matches: readonly HistoryMatch[],
  before: Date,
  limit = 10,
): AllCompetitionsFormEntry[] {
  return playedBefore(
    matches.filter((m) => m.home.id === teamId || m.away.id === teamId),
    before,
  )
    .slice(0, limit)
    .map((m) => {
      const isHome = m.home.id === teamId;
      const own = isHome ? m.homeGoals! : m.awayGoals!;
      const other = isHome ? m.awayGoals! : m.homeGoals!;
      return {
        fixtureId: String(m.fixtureId),
        date: m.kickoffAt.toISOString(),
        competition: m.competition,
        opponent: isHome ? m.away : m.home,
        venue: isHome ? 'home' : 'away',
        score: { home: m.homeGoals!, away: m.awayGoals! },
        penalties: penalties(m),
        result: own > other ? 'G' : own < other ? 'P' : 'E',
      };
    });
}

export interface HeadToHeadMatch {
  fixtureId: string;
  date: string;
  competition: { id: number; name: string };
  home: TeamRef;
  away: TeamRef;
  score: { home: number; away: number };
  penalties: { home: number; away: number } | null;
  /** teams.id del ganador por goles; null si empató (aunque haya habido penales). */
  winnerTeamId: number | null;
}

export interface HeadToHead {
  matches: HeadToHeadMatch[];
  /**
   * Sobre los partidos de `matches`. homeTeamWins / awayTeamWins se refieren al
   * local y visitante del partido analizado, sin importar dónde jugaron antes.
   */
  summary: {
    matches: number;
    homeTeamWins: number;
    awayTeamWins: number;
    draws: number;
  };
}

/** Últimos `limit` enfrentamientos entre los dos equipos antes de `before`. */
export function buildHeadToHead(
  homeTeamId: number,
  awayTeamId: number,
  matches: readonly HistoryMatch[],
  before: Date,
  limit = 5,
): HeadToHead {
  const pair = new Set([homeTeamId, awayTeamId]);
  const list = playedBefore(
    matches.filter(
      (m) =>
        m.home.id !== m.away.id && pair.has(m.home.id) && pair.has(m.away.id),
    ),
    before,
  )
    .slice(0, limit)
    .map((m): HeadToHeadMatch => {
      const winnerTeamId =
        m.homeGoals! > m.awayGoals!
          ? m.home.id
          : m.homeGoals! < m.awayGoals!
            ? m.away.id
            : null;
      return {
        fixtureId: String(m.fixtureId),
        date: m.kickoffAt.toISOString(),
        competition: m.competition,
        home: m.home,
        away: m.away,
        score: { home: m.homeGoals!, away: m.awayGoals! },
        penalties: penalties(m),
        winnerTeamId,
      };
    });
  return {
    matches: list,
    summary: {
      matches: list.length,
      homeTeamWins: list.filter((m) => m.winnerTeamId === homeTeamId).length,
      awayTeamWins: list.filter((m) => m.winnerTeamId === awayTeamId).length,
      draws: list.filter((m) => m.winnerTeamId === null).length,
    },
  };
}

export interface StatsRow {
  shotsTotal: number | null;
  shotsOnGoal: number | null;
  possession: number | null;
  corners: number | null;
}

export interface StatsAverage {
  /** Partidos con estadísticas que entraron en el promedio. */
  matches: number;
  shots: number | null;
  shotsOnGoal: number | null;
  /** 0-100 */
  possession: number | null;
  corners: number | null;
}

/** Promedio por campo; un dato faltante (null) no cuenta en ese campo. */
export function averageStats(rows: readonly StatsRow[]): StatsAverage {
  const avg = (k: keyof StatsRow) => {
    const vals = rows.map((r) => r[k]).filter((v): v is number => v !== null);
    return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
  };
  return {
    matches: rows.length,
    shots: avg('shotsTotal'),
    shotsOnGoal: avg('shotsOnGoal'),
    possession: avg('possession'),
    corners: avg('corners'),
  };
}
