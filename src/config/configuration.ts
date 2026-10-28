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
}));

export const modelServiceConfig = registerAs('modelService', () => ({
  url: process.env.MODEL_SERVICE_URL ?? 'http://127.0.0.1:8000',
}));

export type AppConfig = ReturnType<typeof appConfig>;
export type DatabaseConfig = ReturnType<typeof databaseConfig>;
export type ApiFootballConfig = ReturnType<typeof apiFootballConfig>;
export type ModelServiceConfig = ReturnType<typeof modelServiceConfig>;
