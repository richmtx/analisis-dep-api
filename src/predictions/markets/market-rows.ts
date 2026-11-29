import type { ModelCountMarket, ModelPrediction } from '../model-service.types';

/** Una probabilidad de un mercado, tal como se guarda en la bitácora de mercados. */
export interface MarketRowInput {
  market: string;
  /** '2.5', '' si el mercado no tiene línea. */
  line: string;
  /** over, under, yes, no, home, draw, away, home_or_draw…, o un marcador ("2-1"). */
  side: string;
  probability: number;
  /** Valor esperado del conteo (goles, córners…); null si no aplica. */
  expected: number | null;
  /** model_version del mercado (en Dixon-Coles, el de la predicción). */
  modelVersion: string;
  /** El lado más probable de su grupo (partido, mercado, línea). Uno por grupo. */
  isFavorite: boolean;
}

/** 'over_2_5' → ['over', '2.5']; null si la clave no es de una línea. */
export function parseLineKey(key: string): [string, string] | null {
  const m = /^(over|under)_(\d+)_(\d+)$/.exec(key);
  return m ? [m[1], `${m[2]}.${m[3]}`] : null;
}

type RowDraft = Omit<MarketRowInput, 'isFavorite'>;

function lineRows(
  market: string,
  lines: Record<string, number> | undefined,
  expected: number | null,
  modelVersion: string,
): RowDraft[] {
  const out: RowDraft[] = [];
  for (const [key, probability] of Object.entries(lines ?? {})) {
    const parsed = parseLineKey(key);
    if (!parsed || !Number.isFinite(probability)) continue;
    out.push({
      market,
      line: parsed[1],
      side: parsed[0],
      probability,
      expected,
      modelVersion,
    });
  }
  return out;
}

function countRows(
  market: string,
  m: ModelCountMarket | undefined,
): RowDraft[] {
  if (!m) return [];
  return lineRows(
    market,
    m.lines,
    Number.isFinite(m.expected) ? m.expected : null,
    m.model_version,
  );
}

function simple(
  market: string,
  sides: Record<string, number | undefined>,
  modelVersion: string,
  line = '',
): RowDraft[] {
  return Object.entries(sides)
    .filter((e): e is [string, number] => Number.isFinite(e[1]))
    .map(([side, probability]) => ({
      market,
      line,
      side,
      probability,
      expected: null,
      modelVersion,
    }));
}

/** Marca el lado más probable de cada grupo (empate: el primero). */
function markFavorites(rows: RowDraft[]): MarketRowInput[] {
  const best = new Map<string, RowDraft>();
  for (const r of rows) {
    const k = `${r.market}|${r.line}`;
    const b = best.get(k);
    if (!b || r.probability > b.probability) best.set(k, r);
  }
  return rows.map((r) => ({
    ...r,
    isFavorite: best.get(`${r.market}|${r.line}`) === r,
  }));
}

/**
 * Todos los mercados de una predicción (salvo el 1X2, que ya está en
 * pre_match_predictions): los de Dixon-Coles (response_schema_version 2) y los
 * de extra_markets (versión 3). Lo que falte en la respuesta simplemente no
 * aparece.
 */
export function extractMarketRows(p: ModelPrediction): MarketRowInput[] {
  const dc = p.dixon_coles;
  const v = p.model_version;
  const rows: RowDraft[] = [];

  const xg = dc.expected_goals
    ? dc.expected_goals.home + dc.expected_goals.away
    : null;
  if (dc.totals) {
    rows.push(...lineRows('goals_total', dc.totals, xg, v));
  } else if (Number.isFinite(dc.over_2_5)) {
    // Respuestas de la versión 1: solo la línea 2.5.
    rows.push(
      ...simple(
        'goals_total',
        { over: dc.over_2_5, under: 1 - dc.over_2_5 },
        v,
        '2.5',
      ).map((r) => ({ ...r, expected: xg })),
    );
  }
  if (Number.isFinite(dc.btts)) {
    rows.push(...simple('btts', { yes: dc.btts, no: 1 - dc.btts }, v));
  }
  if (dc.double_chance) {
    rows.push(...simple('double_chance', { ...dc.double_chance }, v));
  }
  if (dc.clean_sheet) {
    const { home, away } = dc.clean_sheet;
    rows.push(...simple('clean_sheet_home', { yes: home, no: 1 - home }, v));
    rows.push(...simple('clean_sheet_away', { yes: away, no: 1 - away }, v));
  }
  if (dc.top_scores?.length) {
    const scores: Record<string, number> = {};
    for (const s of dc.top_scores)
      scores[`${s.home}-${s.away}`] = s.probability;
    rows.push(...simple('correct_score', scores, v));
  }

  const x = p.extra_markets;
  if (x) {
    rows.push(...countRows('corners_total', x.corners?.total));
    rows.push(...countRows('corners_home', x.corners?.home));
    rows.push(...countRows('corners_away', x.corners?.away));
    rows.push(...countRows('shots_on_target_total', x.shots_on_target?.total));
    rows.push(...countRows('shots_on_target_home', x.shots_on_target?.home));
    rows.push(...countRows('shots_on_target_away', x.shots_on_target?.away));
    rows.push(...countRows('cards_total', x.cards?.total));
    const ht = x.first_half?.result;
    if (ht) {
      rows.push(
        ...simple(
          'first_half_result',
          { home: ht.home, draw: ht.draw, away: ht.away },
          ht.model_version,
        ),
      );
    }
    rows.push(...countRows('first_half_goals', x.first_half?.goals));
  }
  return markFavorites(rows);
}
