import {
  compareMarketLine,
  marketDef,
  sideLabel,
} from '../predictions/markets/market-catalog';
import {
  type MatchFacts,
  PENDING_MESSAGES,
  type PendingReason,
  countedCaptures,
  gradeSide,
  resolveGroup,
} from '../predictions/markets/market-grading';

/** Una fila de pre_match_market_predictions (o un lado del 1X2 previo). */
export interface CaptureRow {
  market: string;
  line: string;
  side: string;
  probability: number;
  expected: number | null;
  modelVersion: string;
  isFavorite: boolean;
  capturedAt: Date;
  actual: string | null;
  hit: boolean | null;
  logLoss: number | null;
  brier: number | null;
  gradedAt: Date | null;
}

export interface MarketSideView {
  side: string;
  /** "Más de 2.5", "Sí", "Local o empate", "2-1"… */
  label: string;
  probability: number;
  /** El lado más probable del mercado. */
  isFavorite: boolean;
  /** ¿Se cumplió? null mientras no se califica. */
  hit: boolean | null;
  logLoss: number | null;
  brier: number | null;
}

export interface MarketView {
  market: string;
  label: string;
  /** '' si el mercado no tiene línea. */
  line: string;
  modelVersion: string;
  /** Cuándo se calculó la predicción que cuenta (la última antes del inicio). ISO 8601. */
  capturedAt: string;
  /** Capturas anteriores del mismo mercado y línea que quedaron reemplazadas. */
  earlierCaptures: number;
  /** Valor esperado (goles, córners, tiros a puerta, tarjetas); null si no aplica. */
  expected: number | null;
  /** graded: ya se sabe el resultado. pending: ver pendingReason. */
  status: 'graded' | 'pending';
  pendingReason: PendingReason | null;
  pendingMessage: string | null;
  /** Resultado real: "5" (conteo), "2-1" (marcador) o home/draw/away. */
  actual: string | null;
  favoriteSide: string;
  /** ¿Se cumplió el lado más probable? null si está pendiente. */
  favoriteHit: boolean | null;
  sides: MarketSideView[];
}

const SIDE_ORDER = [
  'over',
  'under',
  'yes',
  'no',
  'home',
  'draw',
  'away',
  'home_or_draw',
  'home_or_away',
  'draw_or_away',
];
const sideRank = (s: string) => {
  const i = SIDE_ORDER.indexOf(s);
  return i < 0 ? SIDE_ORDER.length : i;
};

/**
 * Vista de cada mercado de un partido: por grupo (mercado, línea), la última
 * captura antes del inicio, con su calificación guardada o, si todavía no se
 * corre la calificación pero ya hay datos, la que le tocará.
 */
export function buildMarketViews(
  rows: readonly CaptureRow[],
  kickoffAt: Date,
  facts: MatchFacts,
): MarketView[] {
  const counted = countedCaptures(rows, kickoffAt);
  const groups = new Map<string, CaptureRow[]>();
  for (const r of counted) {
    const k = `${r.market}|${r.line}`;
    groups.set(k, [...(groups.get(k) ?? []), r]);
  }
  const views: MarketView[] = [];
  for (const g of groups.values()) {
    const { market, line } = g[0];
    const earlier = new Set(
      rows
        .filter(
          (r) =>
            r.market === market &&
            r.line === line &&
            r.capturedAt.getTime() < g[0].capturedAt.getTime(),
        )
        .map((r) => r.capturedAt.getTime()),
    ).size;
    views.push(groupView(g, earlier, facts));
  }
  return views.sort(compareMarketLine);
}

function groupView(
  g: CaptureRow[],
  earlierCaptures: number,
  facts: MatchFacts,
): MarketView {
  const first = g[0];
  const stored = g.every((r) => r.gradedAt !== null);
  const res = stored ? null : resolveGroup(first.market, first.line, facts);
  const pending = res?.kind === 'pending' ? res.reason : null;
  const sides: MarketSideView[] = [...g]
    .sort(
      (a, b) =>
        sideRank(a.side) - sideRank(b.side) || b.probability - a.probability,
    )
    .map((r) => {
      let grade: { hit: boolean; logLoss: number; brier: number } | null = null;
      if (stored) {
        grade = { hit: r.hit!, logLoss: r.logLoss!, brier: r.brier! };
      } else if (res?.kind === 'resolved') {
        grade = gradeSide(r.probability, res.occurred(r.side));
      }
      return {
        side: r.side,
        label: sideLabel(r.side, r.line),
        probability: r.probability,
        isFavorite: r.isFavorite,
        hit: grade?.hit ?? null,
        logLoss: grade?.logLoss ?? null,
        brier: grade?.brier ?? null,
      };
    });
  const fav = sides.find((s) => s.isFavorite) ?? sides[0];
  return {
    market: first.market,
    label: marketDef(first.market)?.label ?? first.market,
    line: first.line,
    modelVersion: first.modelVersion,
    capturedAt: first.capturedAt.toISOString(),
    earlierCaptures,
    expected: first.expected,
    status: pending ? 'pending' : 'graded',
    pendingReason: pending,
    pendingMessage: pending ? PENDING_MESSAGES[pending] : null,
    actual: stored
      ? first.actual
      : res?.kind === 'resolved'
        ? res.actual
        : null,
    favoriteSide: fav.side,
    favoriteHit: pending ? null : fav.hit,
    sides,
  };
}
