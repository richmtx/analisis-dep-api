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
  odds: {
    enabled: envBool('SYNC_ODDS_ENABLED', true),
    /** Hora del día (0-23, hora de México) de la captura diaria de cuotas. */
    hour: envInt('SYNC_ODDS_HOUR', 5),
    /** Si quedan menos créditos de The Odds API, la captura no corre. */
    minRemainingCredits: envInt('SYNC_ODDS_MIN_REMAINING_CREDITS', 30),
  },
  enrichment: {
    enabled: envBool('SYNC_ENRICHMENT_ENABLED', true),
    intervalMinutes: envInt('SYNC_ENRICHMENT_INTERVAL_MINUTES', 60),
    /** Solicitudes del día que no toca: quedan para la sincronización normal. */
    reserveRequests: envInt('SYNC_ENRICHMENT_RESERVE_REQUESTS', 1000),
    /** Antigüedad máxima de los partidos de cada equipo en la temporada actual. */
    teamRefreshHours: envInt('SYNC_ENRICHMENT_TEAM_REFRESH_HOURS', 24),
  },
  live: {
    enabled: envBool('SYNC_LIVE_ENABLED', true),
    intervalSeconds: envInt('SYNC_LIVE_INTERVAL_SECONDS', 60),
    /** Se empieza a consultar este tiempo antes del inicio. */
    leadMinutes: envInt('SYNC_LIVE_LEAD_MINUTES', 15),
    /** Un partido que empezó hace más de esto ya no se vigila (dato viejo). */
    staleHours: 4,
    /** Desde este tiempo antes del inicio se buscan las alineaciones. */
    lineupsLeadMinutes: envInt('SYNC_LIVE_LINEUPS_LEAD_MINUTES', 60),
    /** Cada cuánto se vuelve a buscar mientras no estén publicadas. */
    lineupsEveryMinutes: envInt('SYNC_LIVE_LINEUPS_EVERY_MINUTES', 15),
  },
  /** Si quedan menos solicitudes del día, la sincronización no corre. */
  minRemainingRequests: envInt('SYNC_MIN_REMAINING_REQUESTS', 200),
}));

export const oddsApiConfig = registerAs('oddsApi', () => ({
  key: process.env.ODDS_API_KEY ?? '',
  url: process.env.ODDS_API_URL || 'https://api.the-odds-api.com/v4',
  /** Una sola región: cada llamada a /odds cuesta 1 crédito (1 mercado × 1 región). */
  region: process.env.ODDS_API_REGION || 'eu',
  /** Casa preferida; si un partido no la trae, se usa el promedio de las demás. */
  preferredBookmaker: 'pinnacle',
  /** Diferencia máxima entre la hora de The Odds API y la de API-Football. */
  matchToleranceHours: envInt('ODDS_MATCH_TOLERANCE_HOURS', 6),
  /**
   * Las copas europeas se piden solo si alguna tiene un partido sin empezar en
   * las próximas horas: así no se gasta un crédito en días sin jornada.
   */
  cupWindowHours: envInt('ODDS_CUP_WINDOW_HOURS', 48),
}));

export type AppConfig = ReturnType<typeof appConfig>;
export type DatabaseConfig = ReturnType<typeof databaseConfig>;
export type ApiFootballConfig = ReturnType<typeof apiFootballConfig>;
export type ModelServiceConfig = ReturnType<typeof modelServiceConfig>;
export type SyncConfig = ReturnType<typeof syncConfig>;
export type OddsApiConfig = ReturnType<typeof oddsApiConfig>;
