/** Liga que el backend sabe ingerir y mostrar. */
export interface SupportedLeague {
  /** Id de la liga en API-Football. */
  apiFootballId: number;
  /** Nombre en español para mostrar. */
  name: string;
  /** País en español. */
  country: string;
  /** Código corto para pestañas y URLs. */
  code: string;
}

/**
 * Catálogo único de ligas soportadas. Los ids se confirmaron con GET /leagues?id=...
 * (nombre y país) el 2026-11-02.
 */
export const SUPPORTED_LEAGUES: readonly SupportedLeague[] = [
  { apiFootballId: 262, name: 'Liga MX', country: 'México', code: 'MX' },
  {
    apiFootballId: 39,
    name: 'Premier League',
    country: 'Inglaterra',
    code: 'EPL',
  },
  { apiFootballId: 140, name: 'La Liga', country: 'España', code: 'LALIGA' },
  { apiFootballId: 135, name: 'Serie A', country: 'Italia', code: 'SERIEA' },
  {
    apiFootballId: 78,
    name: 'Bundesliga',
    country: 'Alemania',
    code: 'BUNDES',
  },
  { apiFootballId: 61, name: 'Ligue 1', country: 'Francia', code: 'LIGUE1' },
];

export const SUPPORTED_LEAGUE_IDS: readonly number[] = SUPPORTED_LEAGUES.map(
  (l) => l.apiFootballId,
);
