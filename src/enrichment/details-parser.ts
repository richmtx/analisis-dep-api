/**
 * Conversión de los bloques statistics, lineups y events de GET /fixtures?ids=
 * a filas de las tablas fixture_team_stats, fixture_lineups(_players) y
 * fixture_events.
 */
import type {
  ApiFixtureEvent,
  ApiFixtureLineup,
  ApiStatValue,
} from '../api-football/models';

export interface TeamStatsValues {
  shotsTotal: number | null;
  shotsOnGoal: number | null;
  shotsOffGoal: number | null;
  shotsBlocked: number | null;
  shotsInsideBox: number | null;
  shotsOutsideBox: number | null;
  possession: number | null;
  corners: number | null;
  fouls: number | null;
  offsides: number | null;
  yellowCards: number | null;
  redCards: number | null;
  saves: number | null;
  passesTotal: number | null;
  passesAccurate: number | null;
  passesPct: number | null;
  expectedGoals: number | null;
  goalsPrevented: number | null;
}

type Kind = 'count' | 'percent' | 'decimal';

/** Tipo de estadística de API-Football → campo y cómo se convierte. */
const STAT_FIELDS: Record<string, [keyof TeamStatsValues, Kind]> = {
  'Total Shots': ['shotsTotal', 'count'],
  'Shots on Goal': ['shotsOnGoal', 'count'],
  'Shots off Goal': ['shotsOffGoal', 'count'],
  'Blocked Shots': ['shotsBlocked', 'count'],
  'Shots insidebox': ['shotsInsideBox', 'count'],
  'Shots outsidebox': ['shotsOutsideBox', 'count'],
  'Ball Possession': ['possession', 'percent'],
  'Corner Kicks': ['corners', 'count'],
  Fouls: ['fouls', 'count'],
  Offsides: ['offsides', 'count'],
  'Yellow Cards': ['yellowCards', 'count'],
  'Red Cards': ['redCards', 'count'],
  'Goalkeeper Saves': ['saves', 'count'],
  'Total passes': ['passesTotal', 'count'],
  'Passes accurate': ['passesAccurate', 'count'],
  'Passes %': ['passesPct', 'percent'],
  expected_goals: ['expectedGoals', 'decimal'],
  goals_prevented: ['goalsPrevented', 'decimal'],
};

function toNumber(value: ApiStatValue): number | null {
  if (value === null) return null;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  const n = Number(value.trim().replace(/%$/, ''));
  return value.trim() !== '' && Number.isFinite(n) ? n : null;
}

/**
 * Convierte un valor según su tipo:
 * - count: null → 0 (la API pone null cuando no hubo ninguno, p. ej. tarjetas rojas).
 * - percent: "37%" → 37; null → null (no se sabe).
 * - decimal: "1.23" → 1.23; null → null.
 * Un texto que no es número queda null.
 */
export function convertStat(value: ApiStatValue, kind: Kind): number | null {
  if (kind === 'count') {
    if (value === null) return 0;
    const n = toNumber(value);
    // Un conteo negativo no tiene sentido: se deja como dato desconocido.
    return n === null || n < 0 ? null : Math.round(n);
  }
  return toNumber(value);
}

/** Estadísticas de un equipo. Lo que la API no trae queda null. */
export function parseTeamStatistics(
  stats: readonly { type: string; value: ApiStatValue }[],
): TeamStatsValues {
  const out = Object.fromEntries(
    Object.values(STAT_FIELDS).map(([field]) => [field, null]),
  ) as unknown as TeamStatsValues;
  for (const { type, value } of stats) {
    const def = STAT_FIELDS[type];
    if (def) out[def[0]] = convertStat(value, def[1]);
  }
  return out;
}

/** Recorta un texto al tamaño de su columna (MySQL estricto rechaza los largos). */
export function fit(
  value: string | null | undefined,
  max: number,
): string | null {
  if (value === null || value === undefined) return null;
  return value.length > max ? value.slice(0, max) : value;
}

/** Entero dentro del rango de la columna; si no, null. */
function inRange(
  value: number | null | undefined,
  min: number,
  max: number,
): number | null {
  return typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= min &&
    value <= max
    ? value
    : null;
}

export interface LineupValues {
  teamApiId: number;
  formation: string | null;
  coachApiId: number | null;
  coachName: string | null;
  players: {
    playerApiId: number | null;
    playerName: string | null;
    number: number | null;
    position: string | null;
    grid: string | null;
    isStarter: boolean;
    sortOrder: number;
  }[];
}

export function parseLineup(lineup: ApiFixtureLineup): LineupValues {
  const players = [
    ...(lineup.startXI ?? []).map((p) => ({ p, isStarter: true })),
    ...(lineup.substitutes ?? []).map((p) => ({ p, isStarter: false })),
  ].map(({ p, isStarter }, i) => ({
    playerApiId: p.player.id ?? null,
    playerName: fit(p.player.name, 120),
    number: inRange(p.player.number, 0, 65535),
    position: fit(p.player.pos, 5),
    grid: fit(p.player.grid, 10),
    isStarter,
    sortOrder: i,
  }));
  return {
    teamApiId: lineup.team.id,
    formation: fit(lineup.formation, 20),
    coachApiId: lineup.coach?.id ?? null,
    coachName: fit(lineup.coach?.name, 120),
    players,
  };
}

export interface EventValues {
  sortOrder: number;
  teamApiId: number | null;
  elapsed: number | null;
  extra: number | null;
  type: string;
  detail: string | null;
  playerApiId: number | null;
  playerName: string | null;
  assistApiId: number | null;
  assistName: string | null;
  subOutApiId: number | null;
  subOutName: string | null;
  subInApiId: number | null;
  subInName: string | null;
  comments: string | null;
}

/**
 * Evento tal como viene, más sub_out/sub_in en los cambios: en "subst",
 * `player` es quien SALE y `assist` quien ENTRA.
 */
export function parseEvent(e: ApiFixtureEvent, sortOrder: number): EventValues {
  const isSub = e.type?.toLowerCase() === 'subst';
  const player = { id: e.player?.id ?? null, name: fit(e.player?.name, 120) };
  const assist = { id: e.assist?.id ?? null, name: fit(e.assist?.name, 120) };
  return {
    sortOrder,
    teamApiId: e.team?.id ?? null,
    elapsed: inRange(e.time?.elapsed, -32768, 32767),
    extra: inRange(e.time?.extra, -32768, 32767),
    type: fit(e.type, 20) ?? '',
    detail: fit(e.detail, 80),
    playerApiId: player.id,
    playerName: player.name,
    assistApiId: assist.id,
    assistName: assist.name,
    subOutApiId: isSub ? player.id : null,
    subOutName: isSub ? player.name : null,
    subInApiId: isSub ? assist.id : null,
    subInName: isSub ? assist.name : null,
    comments: fit(e.comments, 255),
  };
}
