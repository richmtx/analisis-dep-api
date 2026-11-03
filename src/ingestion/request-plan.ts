/** Qué hay en caché (api_raw_responses de menos de 24 h) para una ingesta por lotes. */
export interface CacheState {
  /** Ligas cuyo GET /leagues?id= está en caché. */
  leagues: ReadonlySet<number>;
  /** Pares "liga:temporada" cuyo GET /fixtures está en caché. */
  fixtures: ReadonlySet<string>;
}

export interface RequestPlan {
  /** Solicitudes reales que se gastarán (cuentan contra el límite diario). */
  total: number;
  leagueRequests: number;
  fixturesRequests: number;
  /** Respuestas que saldrán de la caché. */
  fromCache: number;
}

export const fixturesCacheKey = (league: number, season: number) =>
  `${league}:${season}`;

/**
 * Solicitudes que gastará una ingesta por lotes, en el peor caso (si una liga
 * falla antes de pedir sus partidos, se gastan menos).
 *
 * Cada liga pide GET /leagues una sola vez: la primera temporada la descarga
 * (o la toma de caché) y las siguientes la reutilizan desde la caché. Con
 * force se descarga todo de nuevo, pero /leagues sigue siendo una vez por liga.
 */
export function planRequests(
  leagues: readonly number[],
  seasons: readonly number[],
  force: boolean,
  cache: CacheState,
): RequestPlan {
  const uniqueLeagues = [...new Set(leagues)];
  const uniqueSeasons = [...new Set(seasons)];
  const plan: RequestPlan = {
    total: 0,
    leagueRequests: 0,
    fixturesRequests: 0,
    fromCache: 0,
  };
  if (!uniqueSeasons.length) return plan;

  for (const league of uniqueLeagues) {
    if (force || !cache.leagues.has(league)) plan.leagueRequests++;
    // Las demás temporadas leen /leagues desde la caché.
    plan.fromCache += uniqueSeasons.length - 1;
    if (!force && cache.leagues.has(league)) plan.fromCache++;

    for (const season of uniqueSeasons) {
      if (force || !cache.fixtures.has(fixturesCacheKey(league, season))) {
        plan.fixturesRequests++;
      } else {
        plan.fromCache++;
      }
    }
  }
  plan.total = plan.leagueRequests + plan.fixturesRequests;
  return plan;
}
