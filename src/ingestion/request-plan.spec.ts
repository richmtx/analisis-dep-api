import { CacheState, fixturesCacheKey, planRequests } from './request-plan';

const EUROPE = [39, 140, 135, 78, 61];
const SEASONS = [2022, 2023, 2024];
const EMPTY: CacheState = { leagues: new Set(), fixtures: new Set() };

describe('planRequests', () => {
  it('sin caché: una de /leagues por liga y una de /fixtures por temporada', () => {
    expect(planRequests(EUROPE, SEASONS, false, EMPTY)).toEqual({
      total: 20,
      leagueRequests: 5,
      fixturesRequests: 15,
      fromCache: 10,
    });
  });

  it('descuenta lo que ya está en caché', () => {
    const cache: CacheState = {
      leagues: new Set([39, 140]),
      fixtures: new Set([
        fixturesCacheKey(39, 2022),
        fixturesCacheKey(39, 2023),
        fixturesCacheKey(39, 2024),
        fixturesCacheKey(140, 2024),
      ]),
    };
    expect(planRequests(EUROPE, SEASONS, false, cache)).toEqual({
      total: 3 + 11,
      leagueRequests: 3,
      fixturesRequests: 11,
      fromCache: 10 + 2 + 4,
    });
  });

  it('todo en caché no gasta nada', () => {
    const cache: CacheState = {
      leagues: new Set([39]),
      fixtures: new Set(SEASONS.map((s) => fixturesCacheKey(39, s))),
    };
    expect(planRequests([39], SEASONS, false, cache).total).toBe(0);
  });

  it('force ignora la caché, pero /leagues sigue siendo una vez por liga', () => {
    const cache: CacheState = {
      leagues: new Set(EUROPE),
      fixtures: new Set(
        EUROPE.flatMap((l) => SEASONS.map((s) => fixturesCacheKey(l, s))),
      ),
    };
    expect(planRequests(EUROPE, SEASONS, true, cache)).toEqual({
      total: 20,
      leagueRequests: 5,
      fixturesRequests: 15,
      fromCache: 10,
    });
  });

  it('no cuenta dos veces ligas o temporadas repetidas', () => {
    expect(planRequests([39, 39], [2024, 2024], false, EMPTY).total).toBe(2);
  });

  it('una temporada en caché de una liga no sirve para otra liga', () => {
    const cache: CacheState = {
      leagues: new Set(),
      fixtures: new Set([fixturesCacheKey(39, 2024)]),
    };
    expect(planRequests([140], [2024], false, cache).fixturesRequests).toBe(1);
  });

  it('sin temporadas no gasta nada', () => {
    expect(planRequests(EUROPE, [], false, EMPTY).total).toBe(0);
  });
});
