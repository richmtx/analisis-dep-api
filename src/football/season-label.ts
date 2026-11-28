const LIGA_MX = 262;

/**
 * Etiqueta de temporada para mostrar.
 * - Ligas europeas: "2026/27".
 * - Liga MX: la temporada Y es Apertura Y + Clausura Y+1. Se muestra solo lo que
 *   ya existe: "Apertura 2026" mientras no haya partidos del Clausura, y
 *   "Apertura 2025 / Clausura 2026" cuando ya los hay.
 *
 * `phases` son las primeras partes de las rondas de la temporada ("Apertura",
 * "Clausura", "Quarter-finals"…), tal como las escribe API-Football.
 */
export function seasonLabel(
  leagueId: number,
  year: number,
  phases: readonly string[] = [],
): string {
  if (leagueId !== LIGA_MX) {
    return `${year}/${String((year + 1) % 100).padStart(2, '0')}`;
  }
  const hasClausura = phases.some((p) => /^clausura\b/i.test(p.trim()));
  return hasClausura
    ? `Apertura ${year} / Clausura ${year + 1}`
    : `Apertura ${year}`;
}

/** "Clausura - 12" → "Clausura"; "Quarter-finals" → "Quarter-finals". */
export function roundPhase(round: string): string {
  return round.split(' - ')[0].trim();
}
