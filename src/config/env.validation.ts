const NUMERIC_VARS = ['PORT', 'DB_PORT'] as const;
/** Enteros con su mínimo permitido. */
const MIN_INT_VARS: [string, number, number?][] = [
  ['API_FOOTBALL_RATE_LIMIT_PER_MINUTE', 1],
  ['SYNC_FIXTURES_INTERVAL_MINUTES', 1],
  ['SYNC_PREDICTIONS_INTERVAL_MINUTES', 1],
  ['SYNC_PREDICTIONS_WINDOW_HOURS', 1],
  ['SYNC_MIN_REMAINING_REQUESTS', 0],
  ['SYNC_ODDS_HOUR', 0, 23],
  ['SYNC_ODDS_MIN_REMAINING_CREDITS', 0],
  ['ODDS_MATCH_TOLERANCE_HOURS', 1, 48],
  ['ODDS_CUP_WINDOW_HOURS', 1, 168],
  ['SYNC_ENRICHMENT_INTERVAL_MINUTES', 1],
  ['SYNC_ENRICHMENT_RESERVE_REQUESTS', 0],
  ['SYNC_ENRICHMENT_TEAM_REFRESH_HOURS', 1],
  ['SYNC_LIVE_INTERVAL_SECONDS', 15],
  ['SYNC_LIVE_LEAD_MINUTES', 0, 120],
  ['SYNC_LIVE_LINEUPS_LEAD_MINUTES', 0, 240],
  ['SYNC_LIVE_LINEUPS_EVERY_MINUTES', 1, 120],
];
const BOOLEAN_VARS = [
  'SYNC_FIXTURES_ENABLED',
  'SYNC_PREDICTIONS_ENABLED',
  'SYNC_ODDS_ENABLED',
  'SYNC_ENRICHMENT_ENABLED',
  'SYNC_LIVE_ENABLED',
];
const REQUIRED_VARS = ['DB_HOST', 'DB_NAME', 'API_FOOTBALL_URL'] as const;

/** Falla al arrancar si el .env tiene valores inválidos. */
export function validateEnv(
  env: Record<string, unknown>,
): Record<string, unknown> {
  const errors: string[] = [];

  for (const key of REQUIRED_VARS) {
    if (!env[key]) errors.push(`${key} es obligatoria`);
  }
  for (const key of NUMERIC_VARS) {
    const value = env[key];
    if (value !== undefined && value !== '' && isNaN(Number(value))) {
      errors.push(
        `${key} debe ser numérica (valor actual: ${JSON.stringify(value)})`,
      );
    }
  }

  for (const [key, min, max] of MIN_INT_VARS) {
    const value = env[key];
    if (value === undefined || value === '') continue;
    const n = Number(value);
    if (!Number.isInteger(n) || n < min || (max !== undefined && n > max)) {
      errors.push(
        `${key} debe ser un entero ${max !== undefined ? `entre ${min} y ${max}` : `mayor o igual a ${min}`} (valor actual: ${JSON.stringify(value)})`,
      );
    }
  }
  for (const key of BOOLEAN_VARS) {
    const value = env[key];
    if (
      value !== undefined &&
      value !== '' &&
      !['true', 'false'].includes(
        (typeof value === 'string' ? value : JSON.stringify(value))
          .trim()
          .toLowerCase(),
      )
    ) {
      errors.push(
        `${key} debe ser true o false (valor actual: ${JSON.stringify(value)})`,
      );
    }
  }

  if (errors.length) {
    throw new Error(`Configuración .env inválida:\n- ${errors.join('\n- ')}`);
  }
  return env;
}
