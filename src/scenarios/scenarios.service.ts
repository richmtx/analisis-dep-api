import {
  BadRequestException,
  ConflictException,
  HttpException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { translateRound } from '../board/round.util';
import type { Team } from '../football/entities/team.entity';
import { describeStatus } from '../football/fixture-status';
import { MEXICO_TZ, localDateTimeOf } from '../football/timezone.util';
import {
  type ModelFixedResult,
  ModelServiceClient,
  ModelServiceUnavailableError,
} from '../predictions/model-service.client';
import {
  type TeamInfo,
  collectFixtureIds,
  collectTeamIds,
  enrichModelResponse,
} from './scenarios-enrich';
import {
  ScenarioValidationError,
  checkFixturesPending,
  checkTeamsInSeason,
  leagueName,
  parseHypotheticalBody,
  parseLeague,
  parseScenarioBody,
  scenarioKey,
} from './scenarios-validation';
import {
  BASE_VARIANT,
  type CachedResult,
  ScenarioCache,
} from './scenarios.cache';
import { type CurrentSeason, ScenariosData } from './scenarios.data';
import type {
  ScenarioFixtureView,
  ScenarioFixturesResponse,
  ScenarioMeta,
  ScenarioRoundView,
  ScenarioTeamRef,
} from './scenarios.types';

type Json = Record<string, unknown>;

const toRef = (t: Team): ScenarioTeamRef => ({
  id: t.id,
  apiFootballId: t.apiFootballId,
  name: t.name,
  logo: t.logo,
});

/** Página "Escenarios": simulación del resto de la temporada y partidos hipotéticos. */
@Injectable()
export class ScenariosService {
  constructor(
    private readonly client: ModelServiceClient,
    private readonly data: ScenariosData,
    private readonly cache: ScenarioCache,
  ) {}

  /** GET /api/scenarios/simulation?league= */
  async simulation(rawLeague: unknown): Promise<Json> {
    const league = validated(() => parseLeague(rawLeague));
    const res = await modelCall(() =>
      this.cache.get(league, BASE_VARIANT, async () =>
        this.enrich(await this.client.getSimulation(league)),
      ),
    );
    return withMeta(league, res, 0);
  }

  /** GET /api/scenarios/fixtures?league= */
  async fixtures(rawLeague: unknown): Promise<ScenarioFixturesResponse> {
    const league = validated(() => parseLeague(rawLeague));
    const season = await this.season(league);
    const fixtures = await this.data.pendingFixtures(season.id);
    const forecasts = new Map(
      (await this.data.forecasts(fixtures.map((f) => f.id))).map((p) => [
        p.fixtureId,
        p,
      ]),
    );

    const views = fixtures
      .map((f): ScenarioFixtureView => {
        const local = localDateTimeOf(f.kickoffAt, MEXICO_TZ);
        const p = forecasts.get(f.id);
        const dc = p?.response?.dixon_coles;
        return {
          id: f.id,
          apiFootballId: f.apiFootballId,
          round: f.round,
          roundLabel: translateRound(f.round),
          kickoffAt: f.kickoffAt.toISOString(),
          kickoffLocal: local.iso,
          date: local.date,
          time: local.time,
          status: describeStatus(f.statusShort),
          home: toRef(f.homeTeam),
          away: toRef(f.awayTeam),
          model:
            p && dc
              ? {
                  home: dc.home,
                  draw: dc.draw,
                  away: dc.away,
                  forecastAt: p.computedAt.toISOString(),
                  modelVersion: p.modelVersion,
                }
              : null,
        };
      })
      .sort((a, b) => a.kickoffAt.localeCompare(b.kickoffAt) || a.id - b.id);

    // Agrupados por jornada; las jornadas en el orden de su primer partido.
    const rounds = new Map<string, ScenarioRoundView>();
    for (const v of views) {
      const r = rounds.get(v.round) ?? {
        round: v.round,
        label: v.roundLabel,
        fixtures: [],
      };
      r.fixtures.push(v);
      rounds.set(v.round, r);
    }

    return {
      league: { id: league, name: leagueName(league) },
      season: { year: season.year, label: season.label },
      timezone: MEXICO_TZ,
      total: views.length,
      withForecast: views.filter((v) => v.model).length,
      rounds: [...rounds.values()],
    };
  }

  /** POST /api/scenarios/simulation */
  async scenario(body: unknown): Promise<Json> {
    const input = validated(() => parseScenarioBody(body));
    if (!input.fixedResults.length) return this.simulation(input.league);

    const season = await this.season(input.league);
    const fixtures = await this.data.fixturesByIds(
      input.fixedResults.map((f) => f.fixtureId),
    );
    const byId = new Map(fixtures.map((f) => [f.id, f]));
    validated(() => checkFixturesPending(input, byId, season.id));

    const fixed = input.fixedResults.map((r) => ({
      apiFixtureId: byId.get(r.fixtureId)!.apiFootballId,
      input: r,
    }));
    const body_: ModelFixedResult[] = fixed.map(({ apiFixtureId, input: r }) =>
      r.kind === 'result'
        ? { fixture_id: apiFixtureId, result: r.result }
        : {
            fixture_id: apiFixtureId,
            home_goals: r.homeGoals,
            away_goals: r.awayGoals,
          },
    );
    const res = await modelCall(() =>
      this.cache.get(input.league, scenarioKey(fixed), async () =>
        this.enrich(await this.client.simulateScenario(input.league, body_)),
      ),
    );
    return withMeta(input.league, res, fixed.length);
  }

  /** POST /api/scenarios/hypothetical */
  async hypothetical(body: unknown): Promise<Json> {
    const input = validated(() => parseHypotheticalBody(body));
    const season = await this.season(input.league);
    const teams = await this.data.seasonTeams(season.id);
    const inSeason = new Set(teams.map((t) => t.apiFootballId));
    const missing = [input.homeTeamId, input.awayTeamId].filter(
      (id) => !inSeason.has(id),
    );
    const known = new Map(
      (await this.data.teamsByApiIds(missing)).map((t) => [
        t.apiFootballId,
        t.name,
      ]),
    );
    validated(() => checkTeamsInSeason(input, inSeason, known));

    const raw = await modelCall(() =>
      this.client.hypothetical({
        league: input.league,
        home_team_id: input.homeTeamId,
        away_team_id: input.awayTeamId,
        venue: input.venue,
      }),
    );
    return this.enrich(raw);
  }

  private async season(league: number): Promise<CurrentSeason> {
    const season = await this.data.currentSeason(league);
    if (!season) {
      throw new NotFoundException({
        statusCode: 404,
        error: 'Not Found',
        message: `No hay temporada actual cargada de ${leagueName(league)}.`,
      });
    }
    return season;
  }

  private async enrich(raw: Json): Promise<Json> {
    const [teams, fixtures] = await Promise.all([
      this.data.teamsByApiIds(collectTeamIds(raw)),
      this.data.fixtureIdsByApiIds(collectFixtureIds(raw)),
    ]);
    return enrichModelResponse(
      raw,
      new Map<number, TeamInfo>(teams.map((t) => [t.apiFootballId, toRef(t)])),
      new Map(fixtures.map((f) => [f.apiFootballId, f.id])),
    );
  }
}

function withMeta(
  league: number,
  res: CachedResult,
  fixedResults: number,
): Json {
  const head = (res.data.league ?? {}) as Json;
  const method = (res.data.method ?? {}) as Json;
  const meta: ScenarioMeta = {
    league: { id: league, name: leagueName(league) },
    cutoffDate:
      typeof head.ratings_date === 'string' ? head.ratings_date : null,
    cutoffRule: typeof head.cutoff_rule === 'string' ? head.cutoff_rule : null,
    simulations:
      typeof method.simulations === 'number' ? method.simulations : null,
    computedAt: res.computedAt,
    fromCache: res.fromCache,
    fixedResults,
  };
  return { meta, ...res.data };
}

/** Errores de validación → 400 con el mensaje tal cual. */
function validated<T>(fn: () => T): T {
  try {
    return fn();
  } catch (err) {
    if (err instanceof ScenarioValidationError) {
      throw new BadRequestException({
        statusCode: 400,
        error: 'Bad Request',
        message: err.message,
      });
    }
    throw err;
  }
}

/**
 * Errores del servicio de modelos:
 * - 409 (liga sin escenarios por ahora, p. ej. Liga MX) → 409 con su mensaje.
 * - 400/404/422 (algo que el servicio rechaza) → 400 con su mensaje.
 * - Sin respuesta o 5xx → 503 con el motivo.
 */
export async function modelCall<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    if (err instanceof HttpException) throw err;
    if (!(err instanceof ModelServiceUnavailableError)) throw err;
    const code = err.detail?.code ?? null;
    const message = err.detail?.message ?? err.message;
    if (err.status === 409) {
      throw new ConflictException({
        statusCode: 409,
        error: 'Conflict',
        code,
        message,
      });
    }
    if (err.status === 400 || err.status === 404 || err.status === 422) {
      throw new BadRequestException({
        statusCode: 400,
        error: 'Bad Request',
        code,
        message,
      });
    }
    throw new ServiceUnavailableException({
      statusCode: 503,
      error: 'Service Unavailable',
      code: 'model_service_unavailable',
      message: `El servicio de modelos no está disponible: ${err.message}`,
    });
  }
}
