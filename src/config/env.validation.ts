const NUMERIC_VARS = ['PORT', 'DB_PORT'] as const;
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

  if (errors.length) {
    throw new Error(`Configuración .env inválida:\n- ${errors.join('\n- ')}`);
  }
  return env;
}
