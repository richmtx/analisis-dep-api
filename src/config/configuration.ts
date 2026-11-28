import { registerAs } from '@nestjs/config';

export const appConfig = registerAs('app', () => ({
  port: parseInt(process.env.PORT ?? '3000', 10),
  corsOrigin: 'http://localhost:4200',
}));

export const databaseConfig = registerAs('database', () => ({
  host: process.env.DB_HOST ?? 'localhost',
  port: parseInt(process.env.DB_PORT ?? '3306', 10),
  user: process.env.DB_USER ?? '',
  password: process.env.DB_PASSWORD ?? '',
  name: process.env.DB_NAME ?? 'analisis_dep',
}));

export const apiFootballConfig = registerAs('apiFootball', () => ({
  key: process.env.API_FOOTBALL_KEY ?? '',
  url: process.env.API_FOOTBALL_URL ?? 'https://v3.football.api-sports.io',
  /** Solicitudes por minuto que se permite el cliente (el plan Pro admite 300). */
  rateLimitPerMinute: parseInt(
    process.env.API_FOOTBALL_RATE_LIMIT_PER_MINUTE || '10',
    10,
  ),
}));

export const modelServiceConfig = registerAs('modelService', () => ({
  url: process.env.MODEL_SERVICE_URL ?? 'http://127.0.0.1:8000',
}));

/** "true"/"false"; vacío o ausente usa el valor por omisión. */
const envBool = (name: string, fallback: boolean): boolean => {
  const v = process.env[name]?.trim().toLowerCase();
  return v ? v === 'true' : fallback;
};
const envInt = (name: string, fallback: number): number =>
  parseInt(process.env[name] || String(fallback), 10);

export const syncConfig = registerAs('sync', () => ({
  fixtures: {
    enabled: envBool('SYNC_FIXTURES_ENABLED', true),
    intervalMinutes: envInt('SYNC_FIXTURES_INTERVAL_MINUTES', 180),
  },
  predictions: {
    enabled: envBool('SYNC_PREDICTIONS_ENABLED', true),
    intervalMinutes: envInt('SYNC_PREDICTIONS_INTERVAL_MINUTES', 60),
    /** Partidos que empiezan dentro de estas horas. */
    windowHours: envInt('SYNC_PREDICTIONS_WINDOW_HOURS', 48),
  },
  /** Si quedan menos solicitudes del día, la sincronización no corre. */
  minRemainingRequests: envInt('SYNC_MIN_REMAINING_REQUESTS', 200),
}));

export type AppConfig = ReturnType<typeof appConfig>;
export type DatabaseConfig = ReturnType<typeof databaseConfig>;
export type ApiFootballConfig = ReturnType<typeof apiFootballConfig>;
export type ModelServiceConfig = ReturnType<typeof modelServiceConfig>;
export type SyncConfig = ReturnType<typeof syncConfig>;
