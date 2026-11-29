/**
 * Mercados de la bitácora de mercados (pre_match_market_predictions).
 *
 * Cada fila guardada es (partido, mercado, línea, lado). Un "grupo" es
 * (partido, mercado, línea): sus lados son excluyentes, así que en cada grupo
 * se cumple a lo más uno (salvo doble oportunidad, cuyos lados se traslapan).
 * Sin línea, line = ''.
 */

/** Qué datos del partido hacen falta para calificar el mercado. */
export type MarketNeeds = 'score' | 'halftime' | 'stats';

export interface MarketDef {
  key: string;
  /** Para mostrar. */
  label: string;
  /** Familia para filtrar (?market=corners trae corners_home, corners_away y corners_total). */
  family: string;
  /** dixon_coles: de la predicción principal; extra: de extra_markets; pre_match: el 1X2 de pre_match_predictions. */
  source: 'dixon_coles' | 'extra' | 'pre_match';
  needs: MarketNeeds;
}

export const MARKETS: readonly MarketDef[] = [
  {
    key: 'match_result',
    label: 'Resultado del partido (1X2)',
    family: 'match_result',
    source: 'pre_match',
    needs: 'score',
  },
  {
    key: 'goals_total',
    label: 'Goles totales',
    family: 'goals',
    source: 'dixon_coles',
    needs: 'score',
  },
  {
    key: 'btts',
    label: 'Ambos anotan',
    family: 'btts',
    source: 'dixon_coles',
    needs: 'score',
  },
  {
    key: 'double_chance',
    label: 'Doble oportunidad',
    family: 'double_chance',
    source: 'dixon_coles',
    needs: 'score',
  },
  {
    key: 'clean_sheet_home',
    label: 'Portería a cero del local',
    family: 'clean_sheet',
    source: 'dixon_coles',
    needs: 'score',
  },
  {
    key: 'clean_sheet_away',
    label: 'Portería a cero del visitante',
    family: 'clean_sheet',
    source: 'dixon_coles',
    needs: 'score',
  },
  {
    key: 'correct_score',
    label: 'Marcadores más probables',
    family: 'correct_score',
    source: 'dixon_coles',
    needs: 'score',
  },
  {
    key: 'corners_total',
    label: 'Córners totales',
    family: 'corners',
    source: 'extra',
    needs: 'stats',
  },
  {
    key: 'corners_home',
    label: 'Córners del local',
    family: 'corners',
    source: 'extra',
    needs: 'stats',
  },
  {
    key: 'corners_away',
    label: 'Córners del visitante',
    family: 'corners',
    source: 'extra',
    needs: 'stats',
  },
  {
    key: 'shots_on_target_total',
    label: 'Tiros a puerta totales',
    family: 'shots_on_target',
    source: 'extra',
    needs: 'stats',
  },
  {
    key: 'shots_on_target_home',
    label: 'Tiros a puerta del local',
    family: 'shots_on_target',
    source: 'extra',
    needs: 'stats',
  },
  {
    key: 'shots_on_target_away',
    label: 'Tiros a puerta del visitante',
    family: 'shots_on_target',
    source: 'extra',
    needs: 'stats',
  },
  {
    key: 'cards_total',
    label: 'Tarjetas totales',
    family: 'cards',
    source: 'extra',
    needs: 'stats',
  },
  {
    key: 'first_half_result',
    label: 'Resultado al descanso',
    family: 'first_half',
    source: 'extra',
    needs: 'halftime',
  },
  {
    key: 'first_half_goals',
    label: 'Goles del primer tiempo',
    family: 'first_half',
    source: 'extra',
    needs: 'halftime',
  },
];

export const MARKET_KEYS = MARKETS.map((m) => m.key);
export const MARKET_FAMILIES = [...new Set(MARKETS.map((m) => m.family))];
/** Lo que acepta ?market=: un mercado o una familia. */
export const MARKET_FILTER_VALUES = [
  ...new Set([...MARKET_KEYS, ...MARKET_FAMILIES]),
];

const BY_KEY = new Map(MARKETS.map((m) => [m.key, m]));

export function marketDef(key: string): MarketDef | undefined {
  return BY_KEY.get(key);
}

/** Mercados que abarca un valor de ?market= (vacío o desconocido: todos). */
export function marketsForFilter(filter?: string | null): string[] {
  if (!filter) return [...MARKET_KEYS];
  if (BY_KEY.has(filter)) return [filter];
  const fam = MARKETS.filter((m) => m.family === filter).map((m) => m.key);
  return fam.length ? fam : [...MARKET_KEYS];
}

/** Orden para mostrar: el del catálogo, luego la línea de menor a mayor. */
export function compareMarketLine(
  a: { market: string; line: string },
  b: { market: string; line: string },
): number {
  const ia = MARKET_KEYS.indexOf(a.market);
  const ib = MARKET_KEYS.indexOf(b.market);
  if (ia !== ib) return ia - ib;
  const na = Number(a.line);
  const nb = Number(b.line);
  if (a.line !== '' && b.line !== '' && !isNaN(na) && !isNaN(nb))
    return na - nb;
  return a.line.localeCompare(b.line);
}

const SIDE_LABELS: Record<string, string> = {
  over: 'Más de',
  under: 'Menos de',
  yes: 'Sí',
  no: 'No',
  home: 'Local',
  draw: 'Empate',
  away: 'Visitante',
  home_or_draw: 'Local o empate',
  home_or_away: 'Local o visitante',
  draw_or_away: 'Empate o visitante',
};

/** "Más de 2.5", "Local o empate", "2-1"… */
export function sideLabel(side: string, line: string): string {
  const base = SIDE_LABELS[side];
  if (!base) return side; // marcador exacto ("2-1")
  return (side === 'over' || side === 'under') && line
    ? `${base} ${line}`
    : base;
}
