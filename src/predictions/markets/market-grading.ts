import {
  FINISHED_STATUSES,
  LIVE_STATUSES,
  NOT_STARTED_STATUSES,
} from '../../football/fixture-status';
import { marketDef } from './market-catalog';

/** Evita log(0). El mismo valor que la bitácora del 1X2. */
export const MARKET_LOG_LOSS_EPSILON = 1e-15;

export interface Pair {
  home: number;
  away: number;
}

/** Estadísticas de un equipo, tal como están en fixture_team_stats. */
export interface TeamStatsInput {
  corners: number | null;
  shotsOnGoal: number | null;
  yellowCards: number | null;
  redCards: number | null;
  shotsTotal: number | null;
  passesTotal: number | null;
  fouls: number | null;
}

/** Lo que se sabe del partido para calificar sus mercados. */
export interface MatchFacts {
  statusShort: string;
  /** Marcador al minuto 90; null si falta. */
  fulltime: Pair | null;
  halftime: Pair | null;
  /** Conteos definitivos; null si todavía no hay estadísticas que sirvan. */
  stats: { corners: Pair; shotsOnTarget: Pair; cards: Pair } | null;
}

const pair = (h: number | null, a: number | null): Pair | null =>
  h === null || a === null ? null : { home: h, away: a };

/**
 * Un renglón sin tiros, pases ni faltas es un dato que la API no trajo, no un
 * partido sin acciones (misma regla que el modelo, extra_data.py).
 */
function isEmptyStatsRow(s: TeamStatsInput): boolean {
  return (
    (s.shotsTotal ?? 0) === 0 &&
    (s.passesTotal ?? 0) === 0 &&
    (s.fouls ?? 0) === 0
  );
}

/**
 * Conteos que sirven para calificar: solo de la descarga definitiva
 * (details_fetched_at, al terminar; las de la tarea en vivo pueden ser
 * parciales), con los dos equipos completos y no vacíos. Tarjetas = amarillas
 * + rojas (cada roja cuenta como una tarjeta más, igual que en el modelo).
 */
export function definitiveStats(
  detailsFetchedAt: Date | null,
  home: TeamStatsInput | null | undefined,
  away: TeamStatsInput | null | undefined,
): MatchFacts['stats'] {
  if (!detailsFetchedAt || !home || !away) return null;
  for (const s of [home, away]) {
    if (
      s.corners === null ||
      s.shotsOnGoal === null ||
      s.yellowCards === null ||
      s.redCards === null ||
      isEmptyStatsRow(s)
    ) {
      return null;
    }
  }
  return {
    corners: { home: home.corners!, away: away.corners! },
    shotsOnTarget: { home: home.shotsOnGoal!, away: away.shotsOnGoal! },
    cards: {
      home: home.yellowCards! + home.redCards!,
      away: away.yellowCards! + away.redCards!,
    },
  };
}

export function buildMatchFacts(input: {
  statusShort: string;
  fulltimeHome: number | null;
  fulltimeAway: number | null;
  halftimeHome: number | null;
  halftimeAway: number | null;
  detailsFetchedAt: Date | null;
  homeStats?: TeamStatsInput | null;
  awayStats?: TeamStatsInput | null;
}): MatchFacts {
  return {
    statusShort: input.statusShort,
    fulltime: pair(input.fulltimeHome, input.fulltimeAway),
    halftime: pair(input.halftimeHome, input.halftimeAway),
    stats: definitiveStats(
      input.detailsFetchedAt,
      input.homeStats,
      input.awayStats,
    ),
  };
}

/**
 * upcoming: no ha empezado. in_play: en juego. postponed: aplazado.
 * void: no se califica nunca (cancelado, suspendido, adjudicado).
 * missing_*: terminado, pero falta el dato; se califica cuando llegue.
 */
export type PendingReason =
  | 'upcoming'
  | 'in_play'
  | 'postponed'
  | 'void'
  | 'missing_score'
  | 'missing_halftime'
  | 'missing_stats';

export const PENDING_MESSAGES: Record<PendingReason, string> = {
  upcoming: 'El partido no ha empezado.',
  in_play: 'El partido está en juego.',
  postponed: 'El partido se aplazó.',
  void: 'No se califica: el partido no terminó normalmente (cancelado, suspendido o adjudicado).',
  missing_score: 'Falta el marcador al minuto 90.',
  missing_halftime: 'Falta el marcador al descanso.',
  missing_stats:
    'Faltan las estadísticas definitivas del partido; se califica cuando la descarga de datos extra (tarea enrichment) las traiga.',
};

export type GroupResolution =
  | { kind: 'pending'; reason: PendingReason }
  | {
      kind: 'resolved';
      /** Resultado real para mostrar: "5" (conteo), "2-1" (marcador) o home/draw/away. */
      actual: string;
      occurred: (side: string) => boolean;
    };

const resultOf = (p: Pair) =>
  p.home > p.away ? 'home' : p.home < p.away ? 'away' : 'draw';

function overUnder(count: number, line: string) {
  const l = Number(line);
  return {
    kind: 'resolved' as const,
    actual: String(count),
    occurred: (side: string) =>
      side === 'over' ? count > l : side === 'under' ? count < l : false,
  };
}

function yesNo(value: boolean, actual: string) {
  return {
    kind: 'resolved' as const,
    actual,
    occurred: (side: string) =>
      side === 'yes' ? value : side === 'no' ? !value : false,
  };
}

/** Resultado real de un grupo (partido, mercado, línea), o por qué sigue pendiente. */
export function resolveGroup(
  market: string,
  line: string,
  facts: MatchFacts,
): GroupResolution {
  const st = facts.statusShort;
  if (!(FINISHED_STATUSES as readonly string[]).includes(st)) {
    if ((NOT_STARTED_STATUSES as readonly string[]).includes(st))
      return { kind: 'pending', reason: 'upcoming' };
    if ((LIVE_STATUSES as readonly string[]).includes(st))
      return { kind: 'pending', reason: 'in_play' };
    if (st === 'PST') return { kind: 'pending', reason: 'postponed' };
    return { kind: 'pending', reason: 'void' };
  }
  const def = marketDef(market);
  if (!def) return { kind: 'pending', reason: 'void' };

  if (def.needs === 'score') {
    const ft = facts.fulltime;
    if (!ft) return { kind: 'pending', reason: 'missing_score' };
    const score = `${ft.home}-${ft.away}`;
    switch (market) {
      case 'match_result': {
        const r = resultOf(ft);
        return { kind: 'resolved', actual: r, occurred: (s) => s === r };
      }
      case 'goals_total':
        return overUnder(ft.home + ft.away, line);
      case 'btts':
        return yesNo(ft.home > 0 && ft.away > 0, score);
      case 'clean_sheet_home':
        return yesNo(ft.away === 0, score);
      case 'clean_sheet_away':
        return yesNo(ft.home === 0, score);
      case 'double_chance':
        return {
          kind: 'resolved',
          actual: score,
          occurred: (s) =>
            s === 'home_or_draw'
              ? ft.home >= ft.away
              : s === 'home_or_away'
                ? ft.home !== ft.away
                : s === 'draw_or_away'
                  ? ft.home <= ft.away
                  : false,
        };
      case 'correct_score':
        return {
          kind: 'resolved',
          actual: score,
          occurred: (s) => s === score,
        };
    }
  }

  if (def.needs === 'halftime') {
    const ht = facts.halftime;
    if (!ht) return { kind: 'pending', reason: 'missing_halftime' };
    if (market === 'first_half_result') {
      const r = resultOf(ht);
      return { kind: 'resolved', actual: r, occurred: (s) => s === r };
    }
    if (market === 'first_half_goals')
      return overUnder(ht.home + ht.away, line);
  }

  if (def.needs === 'stats') {
    const s = facts.stats;
    if (!s) return { kind: 'pending', reason: 'missing_stats' };
    const counts: Record<string, number> = {
      corners_total: s.corners.home + s.corners.away,
      corners_home: s.corners.home,
      corners_away: s.corners.away,
      shots_on_target_total: s.shotsOnTarget.home + s.shotsOnTarget.away,
      shots_on_target_home: s.shotsOnTarget.home,
      shots_on_target_away: s.shotsOnTarget.away,
      cards_total: s.cards.home + s.cards.away,
    };
    if (market in counts) return overUnder(counts[market], line);
  }
  return { kind: 'pending', reason: 'void' };
}

export interface SideGrade {
  /** ¿Se cumplió este lado? */
  hit: boolean;
  /** Log loss binario del lado: −[y·ln p + (1−y)·ln(1−p)]. */
  logLoss: number;
  /** (p − y)². */
  brier: number;
}

export function gradeSide(probability: number, hit: boolean): SideGrade {
  const p = Math.min(
    Math.max(probability, MARKET_LOG_LOSS_EPSILON),
    1 - MARKET_LOG_LOSS_EPSILON,
  );
  const y = hit ? 1 : 0;
  return {
    hit,
    logLoss: -(y * Math.log(p) + (1 - y) * Math.log(1 - p)),
    brier: (probability - y) ** 2,
  };
}

/**
 * De todas las capturas de un partido, las que cuentan: por grupo (mercado,
 * línea), la última hecha antes del inicio. Las demás quedan como historial.
 */
export function countedCaptures<
  T extends { market: string; line: string; capturedAt: Date },
>(rows: readonly T[], kickoffAt: Date): T[] {
  const latest = new Map<string, number>();
  for (const r of rows) {
    const t = r.capturedAt.getTime();
    if (t >= kickoffAt.getTime()) continue;
    const k = `${r.market}|${r.line}`;
    if (!latest.has(k) || t > latest.get(k)!) latest.set(k, t);
  }
  return rows.filter(
    (r) => latest.get(`${r.market}|${r.line}`) === r.capturedAt.getTime(),
  );
}
