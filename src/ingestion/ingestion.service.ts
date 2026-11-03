import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
} from '@nestjs/common';
import { DataSource, EntityManager, In, IsNull } from 'typeorm';
import { ApiFootballService } from '../api-football/api-football.service';
import {
  ApiFixtureItem,
  ApiFixtureVenue,
  ApiLeagueItem,
  ApiSeason,
} from '../api-football/models';
import { Competition } from '../football/entities/competition.entity';
import { Fixture } from '../football/entities/fixture.entity';
import { Season } from '../football/entities/season.entity';
import { Team } from '../football/entities/team.entity';
import { Venue } from '../football/entities/venue.entity';
import { RequestPlan, fixturesCacheKey, planRequests } from './request-plan';

/** Respuestas de menos de este tiempo se reutilizan desde api_raw_responses. */
const CACHE_MAX_AGE_HOURS = 24;

export interface UpsertCount {
  created: number;
  updated: number;
}

export interface IngestionSummary {
  league: number;
  season: number;
  competition: 'created' | 'updated';
  seasonRow: 'created' | 'updated';
  teams: UpsertCount;
  venues: UpsertCount;
  fixtures: UpsertCount;
  apiRequests: {
    /** Solicitudes reales a API-Football (cuentan contra el límite diario). */
    spent: number;
    /** Respuestas tomadas de api_raw_responses (menos de 24 h). */
    fromCache: number;
  };
}

export type BatchItemResult =
  | { league: number; season: number; status: 'ok'; summary: IngestionSummary }
  | { league: number; season: number; status: 'error'; error: string };

export interface BatchSummary {
  leagues: number[];
  seasons: number[];
  force: boolean;
  apiRequests: {
    /** Cálculo previo, en el peor caso. */
    estimated: RequestPlan;
    /** Solicitudes reales hechas a API-Football durante el lote. */
    spent: number;
    remainingBefore: number;
    /** Al terminar (menor entre /status y el último encabezado); null si /status no respondió. */
    remainingAfter: number | null;
  };
  ok: number;
  failed: number;
  results: BatchItemResult[];
}

@Injectable()
export class IngestionService {
  private readonly logger = new Logger(IngestionService.name);

  constructor(
    private readonly apiFootball: ApiFootballService,
    private readonly dataSource: DataSource,
  ) {}

  /**
   * Descarga liga + partidos y los guarda con upsert por api_football_id.
   * Las llamadas a la API van antes de la transacción: así la respuesta cruda queda
   * guardada aunque falle el guardado, y la transacción no se queda abierta esperando red.
   */
  async ingestFixtures(
    leagueId: number,
    seasonYear: number,
    force = false,
    /** En un lote con force, /leagues se fuerza solo en la primera temporada de cada liga. */
    forceLeague = force,
  ): Promise<IngestionSummary> {
    const cacheOptions = { maxAgeHours: CACHE_MAX_AGE_HOURS, force };

    const leagueRes = await this.apiFootball.getLeague(leagueId, {
      ...cacheOptions,
      force: forceLeague,
    });
    const leagueItem = leagueRes.data.response[0];
    if (!leagueItem) {
      throw new BadRequestException(
        `API-Football no tiene la liga ${leagueId}`,
      );
    }
    const apiSeason = leagueItem.seasons.find((s) => s.year === seasonYear);
    if (!apiSeason) {
      const years = leagueItem.seasons.map((s) => s.year).join(', ');
      throw new BadRequestException(
        `La liga ${leagueId} no tiene temporada ${seasonYear}. Disponibles: ${years}`,
      );
    }

    // Se valida la temporada antes de pedir partidos para no gastar una solicitud de más.
    const fixturesRes = await this.apiFootball.getFixtures(
      leagueId,
      seasonYear,
      cacheOptions,
    );
    const items = fixturesRes.data.response;

    const results = [leagueRes, fixturesRes];
    const apiRequests = {
      spent: results.filter((r) => !r.fromCache).length,
      fromCache: results.filter((r) => r.fromCache).length,
    };

    const summary = await this.dataSource.transaction(async (m) => {
      const competition = await this.upsertCompetition(m, leagueItem);
      const season = await this.upsertSeason(m, competition.entity, apiSeason);
      const teams = await this.upsertTeams(m, items);
      const venues = await this.upsertVenues(m, items);
      const fixtures = await this.upsertFixtures(
        m,
        items,
        competition.entity,
        season.entity,
        teams.byApiId,
        venues.byKey,
      );
      return {
        league: leagueId,
        season: seasonYear,
        competition: competition.status,
        seasonRow: season.status,
        teams: teams.count,
        venues: venues.count,
        fixtures,
        apiRequests,
      };
    });

    this.logger.log(
      `Ingesta ${leagueId}/${seasonYear}: ${JSON.stringify(summary)}`,
    );
    return summary;
  }

  /** Cuántas solicitudes gastaría un lote, según lo que hay hoy en caché. */
  async planBatch(
    leagues: number[],
    seasons: number[],
    force: boolean,
  ): Promise<RequestPlan> {
    const cachedLeagues = new Set<number>();
    const cachedFixtures = new Set<string>();
    if (!force) {
      for (const league of new Set(leagues)) {
        if (
          await this.apiFootball.isLeagueCached(league, CACHE_MAX_AGE_HOURS)
        ) {
          cachedLeagues.add(league);
        }
        for (const season of new Set(seasons)) {
          const cached = await this.apiFootball.isFixturesCached(
            league,
            season,
            CACHE_MAX_AGE_HOURS,
          );
          if (cached) cachedFixtures.add(fixturesCacheKey(league, season));
        }
      }
    }
    return planRequests(leagues, seasons, force, {
      leagues: cachedLeagues,
      fixtures: cachedFixtures,
    });
  }

  /**
   * Ingesta varias ligas y temporadas en orden, con ingestFixtures para cada par.
   * No empieza si las solicitudes restantes del día no alcanzan (409).
   * Si un par falla, sigue con los demás.
   */
  async ingestBatch(
    leaguesIn: number[],
    seasonsIn: number[],
    force = false,
  ): Promise<BatchSummary> {
    const leagues = [...new Set(leaguesIn)];
    const seasons = [...new Set(seasonsIn)];
    const estimated = await this.planBatch(leagues, seasons, force);

    const remainingBefore = await this.apiFootball.getRemainingToday();
    if (estimated.total > remainingBefore) {
      const missing = estimated.total - remainingBefore;
      throw new ConflictException({
        statusCode: 409,
        error: 'Solicitudes insuficientes',
        message: `El lote necesita ${estimated.total} solicitudes y quedan ${remainingBefore} hoy; faltan ${missing}.`,
        needed: estimated.total,
        remaining: remainingBefore,
        missing,
        estimated,
      });
    }

    this.logger.log(
      `Lote: ${leagues.length} ligas x ${seasons.length} temporadas, ${estimated.total} solicitudes estimadas, ${remainingBefore} disponibles`,
    );
    const callsBefore = this.apiFootball.realRequestCount;
    const results: BatchItemResult[] = [];

    for (const league of leagues) {
      let skipReason: string | null = null;
      for (const [i, season] of seasons.entries()) {
        if (skipReason) {
          results.push({ league, season, status: 'error', error: skipReason });
          continue;
        }
        try {
          const summary = await this.ingestFixtures(
            league,
            season,
            force,
            force && i === 0,
          );
          results.push({ league, season, status: 'ok', summary });
        } catch (err) {
          const error = err instanceof Error ? err.message : String(err);
          this.logger.error(`Lote ${league}/${season} falló: ${error}`);
          results.push({ league, season, status: 'error', error });
          // Si /leagues no quedó en caché, las demás temporadas volverían a pedirla y a fallar.
          const leagueCached = await this.apiFootball.isLeagueCached(
            league,
            CACHE_MAX_AGE_HOURS,
          );
          if (!leagueCached) {
            skipReason = `Omitida: falló /leagues para la liga ${league} (${error})`;
          }
        }
      }
    }

    let remainingAfter: number | null = null;
    try {
      remainingAfter = await this.apiFootball.getRemainingToday();
    } catch (err) {
      this.logger.warn(
        `No se pudo leer /status al final del lote: ${String(err)}`,
      );
    }

    const ok = results.filter((r) => r.status === 'ok').length;
    const summary: BatchSummary = {
      leagues,
      seasons,
      force,
      apiRequests: {
        estimated,
        spent: this.apiFootball.realRequestCount - callsBefore,
        remainingBefore,
        remainingAfter,
      },
      ok,
      failed: results.length - ok,
      results,
    };
    this.logger.log(
      `Lote terminado: ${ok} bien, ${summary.failed} con error, ${summary.apiRequests.spent} solicitudes gastadas`,
    );
    return summary;
  }

  private async upsertCompetition(m: EntityManager, item: ApiLeagueItem) {
    const repo = m.getRepository(Competition);
    const existing = await repo.findOneBy({ apiFootballId: item.league.id });
    const entity = repo.merge(existing ?? repo.create(), {
      apiFootballId: item.league.id,
      name: item.league.name,
      country: item.country.name,
      type: item.league.type,
      logo: item.league.logo ?? null,
    });
    return {
      entity: await repo.save(entity),
      status: existing ? ('updated' as const) : ('created' as const),
    };
  }

  private async upsertSeason(
    m: EntityManager,
    competition: Competition,
    apiSeason: ApiSeason,
  ) {
    const repo = m.getRepository(Season);
    const existing = await repo.findOneBy({
      competitionId: competition.id,
      year: apiSeason.year,
    });
    const entity = repo.merge(existing ?? repo.create(), {
      competitionId: competition.id,
      year: apiSeason.year,
      startDate: apiSeason.start,
      endDate: apiSeason.end,
      isCurrent: apiSeason.current,
    });
    return {
      entity: await repo.save(entity),
      status: existing ? ('updated' as const) : ('created' as const),
    };
  }

  private async upsertTeams(m: EntityManager, items: ApiFixtureItem[]) {
    const repo = m.getRepository(Team);
    const apiTeams = new Map(
      items
        .flatMap((i) => [i.teams.home, i.teams.away])
        .map((t) => [t.id, t] as const),
    );
    const existing = apiTeams.size
      ? await repo.findBy({ apiFootballId: In([...apiTeams.keys()]) })
      : [];
    const byApiId = new Map(existing.map((t) => [t.apiFootballId, t]));
    const count: UpsertCount = { created: 0, updated: 0 };

    const toSave = [...apiTeams.values()].map((t) => {
      const current = byApiId.get(t.id);
      count[current ? 'updated' : 'created']++;
      return repo.merge(current ?? repo.create(), {
        apiFootballId: t.id,
        name: t.name,
        logo: t.logo ?? null,
      });
    });
    for (const team of await repo.save(toSave)) {
      byApiId.set(team.apiFootballId, team);
    }
    return { byApiId, count };
  }

  /**
   * Algunos estadios llegan sin id; esos se identifican por nombre + ciudad.
   * Si un estadio guardado sin id aparece después con id, se le asigna en vez de duplicarlo.
   */
  private async upsertVenues(m: EntityManager, items: ApiFixtureItem[]) {
    const repo = m.getRepository(Venue);
    const apiVenues = new Map<string, ApiFixtureVenue>();
    for (const { fixture } of items) {
      const key = venueKey(fixture.venue);
      if (key) apiVenues.set(key, fixture.venue);
    }

    const ids = [...apiVenues.values()]
      .map((v) => v.id)
      .filter((id): id is number => id != null);
    const withId: Venue[] = ids.length
      ? await repo.findBy({ apiFootballId: In(ids) })
      : [];
    const withoutId = await repo.findBy({ apiFootballId: IsNull() });
    const byApiId = new Map(withId.map((v) => [v.apiFootballId!, v]));
    const byNameCity = new Map(
      withoutId.map((v) => [nameCityKey(v.name, v.city), v]),
    );

    const count: UpsertCount = { created: 0, updated: 0 };
    const keys: string[] = [];
    const toSave: Venue[] = [];
    for (const [key, v] of apiVenues) {
      const name = v.name ?? `Estadio ${v.id}`;
      const current =
        (v.id != null ? byApiId.get(v.id) : undefined) ??
        byNameCity.get(nameCityKey(name, v.city));
      count[current ? 'updated' : 'created']++;
      keys.push(key);
      toSave.push(
        repo.merge(current ?? repo.create(), {
          apiFootballId: v.id ?? current?.apiFootballId ?? null,
          name,
          city: v.city ?? null,
        }),
      );
    }

    const saved = await repo.save(toSave);
    const byKey = new Map(keys.map((key, i) => [key, saved[i]]));
    return { byKey, count };
  }

  private async upsertFixtures(
    m: EntityManager,
    items: ApiFixtureItem[],
    competition: Competition,
    season: Season,
    teams: Map<number, Team>,
    venues: Map<string, Venue>,
  ): Promise<UpsertCount> {
    const repo = m.getRepository(Fixture);
    const ids = items.map((i) => i.fixture.id);
    const existing = ids.length
      ? await repo.findBy({ apiFootballId: In(ids) })
      : [];
    const byApiId = new Map(existing.map((f) => [f.apiFootballId, f]));
    const count: UpsertCount = { created: 0, updated: 0 };

    const toSave = items.map(({ fixture, league, teams: t, goals, score }) => {
      const current = byApiId.get(fixture.id);
      count[current ? 'updated' : 'created']++;
      const key = venueKey(fixture.venue);
      // teams.*.winner no se guarda: en PEN indica el ganador de la tanda, no del partido.
      return repo.merge(current ?? repo.create(), {
        apiFootballId: fixture.id,
        competitionId: competition.id,
        seasonId: season.id,
        round: league.round,
        kickoffAt: new Date(fixture.date),
        statusShort: fixture.status.short,
        homeTeamId: teams.get(t.home.id)!.id,
        awayTeamId: teams.get(t.away.id)!.id,
        venueId: key ? (venues.get(key)?.id ?? null) : null,
        referee: fixture.referee ?? null,
        homeGoals: goals.home,
        awayGoals: goals.away,
        halftimeHome: score.halftime.home,
        halftimeAway: score.halftime.away,
        fulltimeHome: score.fulltime.home,
        fulltimeAway: score.fulltime.away,
        extratimeHome: score.extratime.home,
        extratimeAway: score.extratime.away,
        penaltyHome: score.penalty.home,
        penaltyAway: score.penalty.away,
      });
    });

    await repo.save(toSave, { chunk: 100 });
    return count;
  }
}

function venueKey(v: ApiFixtureVenue): string | null {
  if (v.id != null) return `id:${v.id}`;
  if (v.name) return `name:${nameCityKey(v.name, v.city)}`;
  return null;
}

function nameCityKey(name: string, city: string | null): string {
  return `${name.trim().toLowerCase()}|${(city ?? '').trim().toLowerCase()}`;
}
