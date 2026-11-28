/**
 * Emparejamiento de eventos de The Odds API con partidos de API-Football.
 * Nunca adivina: sin equivalencia o coincidencia exacta del nombre normalizado,
 * el equipo queda sin emparejar y se reporta.
 */

const HOUR_MS = 3_600_000;

/** Minúsculas, sin acentos y sin signos: "Atlético Madrid" → "atletico madrid". */
export function normalizeTeamName(name: string): string {
  return name
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** Equipo de API-Football que juega la temporada actual de la liga. */
export interface LeagueTeam {
  /** teams.id */
  id: number;
  apiFootballId: number;
  name: string;
}

/**
 * Equipo de API-Football para un nombre de The Odds API: primero la tabla de
 * equivalencias, luego el nombre normalizado idéntico. null si no hay ninguno
 * o si el nombre normalizado coincide con más de un equipo.
 */
export function resolveTeam(
  oddsName: string,
  teams: readonly LeagueTeam[],
  aliases: Readonly<Record<string, number>>,
): LeagueTeam | null {
  const aliasId = aliases[oddsName];
  if (aliasId !== undefined) {
    return teams.find((t) => t.apiFootballId === aliasId) ?? null;
  }
  const key = normalizeTeamName(oddsName);
  const same = teams.filter((t) => normalizeTeamName(t.name) === key);
  return same.length === 1 ? same[0] : null;
}

/** Lo que se necesita de un partido de API-Football para emparejarlo. */
export interface FixtureCandidate {
  id: number;
  homeTeamId: number;
  awayTeamId: number;
  kickoffAt: Date;
}

/** Campos de un evento de The Odds API que usa el emparejamiento. */
export interface OddsEventRef {
  id: string;
  home_team: string;
  away_team: string;
  /** ISO 8601 */
  commence_time: string;
}

export type EventMatch<F extends FixtureCandidate> =
  | {
      status: 'matched';
      fixture: F;
      /** Minutos entre la hora de The Odds API y la de API-Football. */
      diffMinutes: number;
    }
  | { status: 'unknown_team'; unknownTeams: string[] }
  | { status: 'no_fixture'; reason: string };

/**
 * Busca el partido con el mismo local y visitante cuya hora de inicio difiera a
 * lo más `toleranceHours`. Si hay varios, el más cercano. Local y visitante
 * invertidos no cuentan: sería otro partido (p. ej. la vuelta de una eliminatoria).
 */
export function matchEvent<F extends FixtureCandidate>(
  event: OddsEventRef,
  teams: readonly LeagueTeam[],
  aliases: Readonly<Record<string, number>>,
  fixtures: readonly F[],
  toleranceHours: number,
): EventMatch<F> {
  const home = resolveTeam(event.home_team, teams, aliases);
  const away = resolveTeam(event.away_team, teams, aliases);
  const unknownTeams = [
    ...(home ? [] : [event.home_team]),
    ...(away ? [] : [event.away_team]),
  ];
  if (!home || !away) return { status: 'unknown_team', unknownTeams };

  const commence = new Date(event.commence_time).getTime();
  const tolerance = toleranceHours * HOUR_MS;
  let best: F | null = null;
  let bestDiff = Infinity;
  for (const f of fixtures) {
    if (f.homeTeamId !== home.id || f.awayTeamId !== away.id) continue;
    const diff = Math.abs(f.kickoffAt.getTime() - commence);
    if (diff <= tolerance && diff < bestDiff) {
      best = f;
      bestDiff = diff;
    }
  }
  if (!best) {
    return {
      status: 'no_fixture',
      reason: `No hay partido ${home.name} vs ${away.name} a ±${toleranceHours} h de ${event.commence_time}`,
    };
  }
  return {
    status: 'matched',
    fixture: best,
    diffMinutes: Math.round(bestDiff / 60_000),
  };
}
