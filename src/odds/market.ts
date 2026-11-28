/** Cuotas h2h de The Odds API: elección de casa, margen y regla de captura. */

export interface Outcomes {
  home: number;
  draw: number;
  away: number;
}

/** Campos de una casa de apuestas en la respuesta de GET /odds. */
export interface OddsBookmakerRef {
  key: string;
  title: string;
  last_update?: string;
  markets: {
    key: string;
    last_update?: string;
    outcomes: { name: string; price: number }[];
  }[];
}

/**
 * Cuotas decimales h2h de una casa. Local y visitante se reconocen por el nombre
 * del evento; el empate es el tercer resultado (no se asume cómo se llama).
 * null si la casa no trae h2h completo.
 */
export function extractH2h(
  bookmaker: OddsBookmakerRef,
  homeName: string,
  awayName: string,
): { prices: Outcomes; lastUpdate: string | null } | null {
  const market = bookmaker.markets.find((m) => m.key === 'h2h');
  if (!market || market.outcomes.length !== 3) return null;
  const home = market.outcomes.find((o) => o.name === homeName);
  const away = market.outcomes.find((o) => o.name === awayName);
  const draw = market.outcomes.find(
    (o) => o.name !== homeName && o.name !== awayName,
  );
  if (!home || !away || !draw) return null;
  const prices = { home: home.price, draw: draw.price, away: away.price };
  if (!Object.values(prices).every((p) => Number.isFinite(p) && p > 1)) {
    return null;
  }
  return {
    prices,
    lastUpdate: market.last_update ?? bookmaker.last_update ?? null,
  };
}

/** Probabilidades sin margen (normalización proporcional) y margen de la casa. */
export function removeMargin(odds: Outcomes): {
  probabilities: Outcomes;
  margin: number;
} {
  const inv = { home: 1 / odds.home, draw: 1 / odds.draw, away: 1 / odds.away };
  const total = inv.home + inv.draw + inv.away;
  return {
    probabilities: {
      home: inv.home / total,
      draw: inv.draw / total,
      away: inv.away / total,
    },
    margin: total - 1,
  };
}

export interface ChosenMarket {
  /** Clave de la casa preferida (p. ej. "pinnacle") o "average". */
  bookmaker: string;
  /** Cuotas decimales; en "average", el promedio de cada resultado. */
  odds: Outcomes;
  /** Casas que entraron en el cálculo (1 si es la preferida). */
  bookmakers: string[];
  /** Última actualización de la casa preferida; en "average", la más reciente. */
  lastUpdate: string | null;
}

/**
 * La casa preferida si trae h2h completo; si no, el promedio de las cuotas de
 * todas las casas que lo traen. null si ninguna lo trae.
 */
export function chooseMarket(
  bookmakers: readonly OddsBookmakerRef[],
  homeName: string,
  awayName: string,
  preferred: string,
): ChosenMarket | null {
  const all = bookmakers
    .map((b) => ({ key: b.key, h2h: extractH2h(b, homeName, awayName) }))
    .filter(
      (b): b is { key: string; h2h: NonNullable<typeof b.h2h> } =>
        b.h2h !== null,
    );
  if (!all.length) return null;

  const pref = all.find((b) => b.key === preferred);
  if (pref) {
    return {
      bookmaker: preferred,
      odds: pref.h2h.prices,
      bookmakers: [preferred],
      lastUpdate: pref.h2h.lastUpdate,
    };
  }
  const avg = (k: keyof Outcomes) =>
    all.reduce((acc, b) => acc + b.h2h.prices[k], 0) / all.length;
  const updates = all
    .map((b) => b.h2h.lastUpdate)
    .filter((u): u is string => u !== null)
    .sort();
  return {
    bookmaker: 'average',
    odds: { home: avg('home'), draw: avg('draw'), away: avg('away') },
    bookmakers: all.map((b) => b.key).sort(),
    lastUpdate: updates.at(-1) ?? null,
  };
}

/**
 * La captura más reciente hecha estrictamente antes de `cutoff` (el inicio del
 * partido, o el momento en que se guardó una predicción previa). null si no hay.
 */
export function latestCaptureBefore<T extends { capturedAt: Date }>(
  snapshots: readonly T[],
  cutoff: Date,
): T | null {
  let best: T | null = null;
  for (const s of snapshots) {
    if (s.capturedAt.getTime() >= cutoff.getTime()) continue;
    if (!best || s.capturedAt.getTime() > best.capturedAt.getTime()) best = s;
  }
  return best;
}
