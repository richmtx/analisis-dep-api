/** Partes puras de GET /api/fixtures/:id/full. */
import type {
  ModelDixonColes,
  ModelPrediction,
} from '../predictions/model-service.types';

// ---------------------------------------------------------------------------
// Mercados de Dixon-Coles

export interface DixonColesMarkets {
  scoreMatrix: {
    /** La cuadrícula va de 0 a maxGoals goles por equipo. */
    maxGoals: number;
    /** probabilities[golesLocal][golesVisitante] */
    probabilities: number[][];
    /** Marcadores con más de maxGoals goles de algún equipo. */
    other: number;
  };
  /** Líneas de goles totales: 0.5, 1.5, 2.5, 3.5, 4.5. */
  totals: { line: number; over: number; under: number }[];
  /** Goles de cada equipo: 0, 1, 2, 3 o más. */
  teamTotals: {
    home: { '0': number; '1': number; '2': number; '3_plus': number };
    away: { '0': number; '1': number; '2': number; '3_plus': number };
  };
  doubleChance: { homeOrDraw: number; homeOrAway: number; drawOrAway: number };
  /** Probabilidad de que cada equipo deje su portería en cero. */
  cleanSheet: { home: number; away: number };
  /** Margen de victoria (local − visitante). */
  margin: {
    away3Plus: number;
    away2: number;
    away1: number;
    draw: number;
    home1: number;
    home2: number;
    home3Plus: number;
  };
}

/** ¿La respuesta trae los mercados (response_schema_version 2)? */
export function hasDixonColesMarkets(dc: ModelDixonColes | undefined): boolean {
  return Boolean(
    dc?.score_matrix &&
    dc.totals &&
    dc.team_totals &&
    dc.double_chance &&
    dc.clean_sheet &&
    dc.margin,
  );
}

export function toDixonColesMarkets(
  dc: ModelDixonColes,
): DixonColesMarkets | null {
  if (!hasDixonColesMarkets(dc)) return null;
  const totals = new Map<number, { over?: number; under?: number }>();
  for (const [key, p] of Object.entries(dc.totals!)) {
    const m = /^(over|under)_(\d+)_(\d+)$/.exec(key);
    if (!m) continue;
    const line = Number(`${m[2]}.${m[3]}`);
    totals.set(line, { ...totals.get(line), [m[1]]: p });
  }
  const sm = dc.score_matrix!;
  const mg = dc.margin!;
  return {
    scoreMatrix: {
      maxGoals: sm.max_goals,
      probabilities: sm.probabilities,
      other: sm.other,
    },
    totals: [...totals.entries()]
      .filter(([, v]) => v.over !== undefined && v.under !== undefined)
      .map(([line, v]) => ({ line, over: v.over!, under: v.under! }))
      .sort((a, b) => a.line - b.line),
    teamTotals: dc.team_totals!,
    doubleChance: {
      homeOrDraw: dc.double_chance!.home_or_draw,
      homeOrAway: dc.double_chance!.home_or_away,
      drawOrAway: dc.double_chance!.draw_or_away,
    },
    cleanSheet: dc.clean_sheet!,
    margin: {
      away3Plus: mg.away_3_plus,
      away2: mg.away_2,
      away1: mg.away_1,
      draw: mg.draw,
      home1: mg.home_1,
      home2: mg.home_2,
      home3Plus: mg.home_3_plus,
    },
  };
}

export type MarketsUnavailableReason =
  /** Hay pronóstico previo, pero se guardó antes de que el modelo diera estos mercados. */
  | 'pre_match_without_markets'
  /** Sin pronóstico previo; la predicción guardada no trae los mercados. */
  | 'prediction_without_markets'
  /** Ni pronóstico previo ni predicción (modelo no disponible o sin modelo para la liga). */
  | 'no_prediction';

export type DixonColesMarketsView =
  | {
      available: true;
      /** pre_match: del pronóstico previo (bitácora). prediction: de la predicción guardada. */
      source: 'pre_match' | 'prediction';
      /** ISO 8601 de cuándo se calculó. */
      computedAt: string;
      /** true si se calculó en el inicio o después (solo puede pasar con source = prediction). */
      afterKickoff: boolean;
      modelVersion: string;
      markets: DixonColesMarkets;
    }
  | {
      available: false;
      reason: MarketsUnavailableReason;
      message: string;
    };

export interface StoredForecast {
  response: ModelPrediction;
  computedAt: Date;
}

const REASONS: Record<MarketsUnavailableReason, string> = {
  pre_match_without_markets:
    'El pronóstico previo de este partido se guardó antes de que el modelo calculara estos mercados; la bitácora no se modifica.',
  prediction_without_markets: 'La predicción guardada no trae estos mercados.',
  no_prediction:
    'No hay pronóstico ni predicción del modelo para este partido.',
};

/**
 * Mercados a mostrar. Si el partido tiene pronóstico previo, solo valen los de
 * ese pronóstico (aunque la predicción actual sí los traiga): si no los tiene,
 * no hay mercados y se dice por qué. Sin pronóstico previo, los de la
 * predicción guardada.
 */
export function selectDixonColesMarkets(
  preMatch: StoredForecast | null,
  prediction: StoredForecast | null,
  kickoffAt: Date,
): DixonColesMarketsView {
  const unavailable = (reason: MarketsUnavailableReason) => ({
    available: false as const,
    reason,
    message: REASONS[reason],
  });
  const view = (f: StoredForecast, source: 'pre_match' | 'prediction') => {
    const markets = toDixonColesMarkets(f.response.dixon_coles);
    return markets
      ? {
          available: true as const,
          source,
          computedAt: f.computedAt.toISOString(),
          afterKickoff: f.computedAt.getTime() >= kickoffAt.getTime(),
          modelVersion: f.response.model_version,
          markets,
        }
      : null;
  };
  if (preMatch) {
    return (
      view(preMatch, 'pre_match') ?? unavailable('pre_match_without_markets')
    );
  }
  if (prediction) {
    return (
      view(prediction, 'prediction') ??
      unavailable('prediction_without_markets')
    );
  }
  return unavailable('no_prediction');
}

// ---------------------------------------------------------------------------
// Estadísticas comparadas

/** Un partido de liga del equipo, desde su punto de vista. null = sin dato. */
export interface TeamMatchStats {
  goalsFor: number | null;
  goalsAgainst: number | null;
  shots: number | null;
  shotsOnGoal: number | null;
  possession: number | null;
  corners: number | null;
  fouls: number | null;
  yellowCards: number | null;
  redCards: number | null;
  expectedGoals: number | null;
}

export type StatAverage = {
  /** null si ningún partido trae el dato. */
  average: number | null;
  /** Partidos que entraron en el promedio. */
  matches: number;
};

export type TeamStatsAverages = { matches: number } & Record<
  keyof TeamMatchStats,
  StatAverage
>;

const STAT_KEYS: (keyof TeamMatchStats)[] = [
  'goalsFor',
  'goalsAgainst',
  'shots',
  'shotsOnGoal',
  'possession',
  'corners',
  'fouls',
  'yellowCards',
  'redCards',
  'expectedGoals',
];

/**
 * Promedio de cada dato y cuántos partidos entraron. Un partido sin ese dato
 * (p. ej. sin xG o sin estadísticas) no cuenta en ese promedio.
 */
export function averageTeamStats(
  rows: readonly TeamMatchStats[],
): TeamStatsAverages {
  const out = { matches: rows.length } as TeamStatsAverages;
  for (const k of STAT_KEYS) {
    const vals = rows.map((r) => r[k]).filter((v): v is number => v !== null);
    out[k] = {
      average: vals.length
        ? vals.reduce((a, b) => a + b, 0) / vals.length
        : null,
      matches: vals.length,
    };
  }
  return out;
}

// ---------------------------------------------------------------------------
// Eventos

export interface EventRow {
  elapsed: number | null;
  extra: number | null;
  teamId: number | null;
  type: string;
  detail: string | null;
  playerApiId: number | null;
  playerName: string | null;
  assistApiId: number | null;
  assistName: string | null;
  comments: string | null;
}

export type EventKind = 'goal' | 'card' | 'substitution' | 'var' | 'other';

export interface PersonRef {
  apiFootballId: number | null;
  name: string | null;
}

export interface MatchEventView {
  minute: number | null;
  extra: number | null;
  /** teams.id */
  teamId: number | null;
  kind: EventKind;
  /** "Normal Goal", "Penalty", "Own Goal", "Yellow Card", "Red Card", "Substitution 1"… */
  detail: string | null;
  /** Goleador, amonestado o jugador revisado por VAR. null en cambios. */
  player: PersonRef | null;
  /** Solo en goles: quien dio la asistencia. */
  assist: PersonRef | null;
  /** Solo en cambios: quien entra (en la API es `assist`). */
  playerIn: PersonRef | null;
  /** Solo en cambios: quien sale (en la API es `player`). */
  playerOut: PersonRef | null;
  comments: string | null;
}

const ref = (id: number | null, name: string | null): PersonRef | null =>
  id === null && name === null ? null : { apiFootballId: id, name };

/** Evento para mostrar. En los cambios, player sale y assist entra. */
export function toEventView(e: EventRow): MatchEventView {
  const type = e.type.toLowerCase();
  const kind: EventKind =
    type === 'goal'
      ? 'goal'
      : type === 'card'
        ? 'card'
        : type === 'subst'
          ? 'substitution'
          : type === 'var'
            ? 'var'
            : 'other';
  const player = ref(e.playerApiId, e.playerName);
  const assist = ref(e.assistApiId, e.assistName);
  return {
    minute: e.elapsed,
    extra: e.extra,
    teamId: e.teamId,
    kind,
    detail: e.detail,
    player: kind === 'substitution' ? null : player,
    assist: kind === 'goal' ? assist : null,
    playerIn: kind === 'substitution' ? assist : null,
    playerOut: kind === 'substitution' ? player : null,
    comments: e.comments,
  };
}
