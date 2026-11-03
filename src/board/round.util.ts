/** Fases de liguilla tal como las escribe API-Football (sin acentos ni mayúsculas). */
const STAGES: Record<string, string> = {
  reclasificacion: 'Reclasificación',
  // Partido que define el último lugar de liguilla después de la reclasificación.
  'play-offs': 'Repechaje',
  'quarter-finals': 'Cuartos de final',
  'semi-finals': 'Semifinales',
  final: 'Final',
};

/**
 * Ronda de API-Football en español:
 * "Apertura - 12" → "Apertura · Jornada 12",
 * "Clausura - Semi-finals" → "Clausura · Semifinales",
 * "Regular Season - 12" (ligas europeas) → "Jornada 12".
 * Si no la reconoce, la devuelve igual.
 */
export function translateRound(round: string): string {
  const raw = round.trim();
  const match = /^(.+?)\s+-\s+(.+)$/.exec(raw);
  if (!match) return translateStage(raw) ?? raw;

  const [, phase, rest] = match;
  // Las ligas de temporada única no tienen torneo: la fase "Regular Season" se omite.
  const singleTable = /^regular\s+season$/i.test(phase);
  if (/^\d+$/.test(rest)) {
    const jornada = `Jornada ${Number(rest)}`;
    return singleTable ? jornada : `${phase} · ${jornada}`;
  }
  const stage = translateStage(rest);
  return stage ? `${phase} · ${stage}` : raw;
}

function translateStage(stage: string): string | undefined {
  const key = stage
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim();
  return STAGES[key];
}
