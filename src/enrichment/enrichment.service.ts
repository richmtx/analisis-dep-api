import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource, EntityManager, In } from 'typeorm';
import {
  ApiFootballService,
  MAX_IDS_PER_REQUEST,
} from '../api-football/api-football.service';
import { ApiFixtureItem } from '../api-football/models';
import { SyncConfig } from '../config/configuration';
import { Fixture } from '../football/entities/fixture.entity';
import {
  FINISHED_STATUSES,
  NOT_STARTED_STATUSES,
} from '../football/fixture-status';
import {
  PurgeSummary,
  purgeExcludedCompetitions,
} from '../ingestion/excluded-competitions';
import { IngestionService, StoreSummary } from '../ingestion/ingestion.service';
import { parseEvent, parseLineup, parseTeamStatistics } from './details-parser';
import {
  EnrichmentBacklog,
  EnrichmentEstimate,
  RequestBudget,
  availableBudget,
  estimateRequests,
  needsHeadToHeadRefresh,
  needsTeamSeasonFetch,
} from './enrichment-plan';
import {
  HeadToHeadFetch,
  TeamSeasonFetch,
} from './entities/enrichment-fetch.entity';
import { FixtureEvent } from './entities/fixture-event.entity';
import {
  FixtureLineup,
  FixtureLineupPlayer,
} from './entities/fixture-lineup.entity';
import { FixtureTeamStats } from './entities/fixture-team-stats.entity';

const HOUR_MS = 3_600_000;
/** Partidos que se piden en el historial entre equipos. */
const H2H_LAST = 10;
/** Margen para las /leagues que pueda pedir storeFixtureItems por cada respuesta. */
const LOOKUP_SLACK = 5;

interface TeamSeasonTodo {
  teamId: number;
  teamApiId: number;
  season: number;
  isCurrent: boolean;
}

interface PairTodo {
  teamAId: number;
  teamBId: number;
  teamAApiId: number;
  teamBApiId: number;
}

export interface EnrichmentPlan {
  backlog: EnrichmentBacklog;
  estimate: EnrichmentEstimate;
  remainingToday: number | null;
  reserve: number;
  budgetToday: number | null;
  /** true si todo el pendiente cabe en el presupuesto de hoy. */
  fitsToday: boolean | null;
}

export interface EnrichmentResult {
  status: 'success' | 'partial' | 'error' | 'skipped';
  requestsSpent: number;
  budget: number;
  remainingBefore: number;
  headToHead: { pairs: number; fixtures: StoreSummary['fixtures'] };
  teamFixtures: { teamSeasons: number; fixtures: StoreSummary['fixtures'] };
  details: {
    requests: number;
    fixtures: number;
    withStatistics: number;
    lineups: number;
    events: number;
  };
  newCompetitions: number[];
  /** Partidos descartados por ser de competiciones excluidas. */
  excludedSkipped: number;
  /** Lo que se borró al empezar de competiciones excluidas ya guardadas. */
  purged: PurgeSummary;
  skippedGroups: StoreSummary['skipped'];
  /** Lo que quedó pendiente al terminar (se reanuda en la siguiente corrida). */
  pendingAfter: EnrichmentBacklog;
  message: string | null;
}

/**
 * Descarga de datos extra de API-Football, reanudable y con presupuesto:
 * 1. Historial entre equipos de los partidos próximos.
 * 2. Partidos de cada equipo en todas las competiciones (temporada actual y anterior).
 * 3. Estadísticas, alineaciones y eventos de los partidos terminados de las seis ligas.
 * Nunca gasta la reserva diaria (SYNC_ENRICHMENT_RESERVE_REQUESTS).
 */
@Injectable()
export class EnrichmentService {
  private readonly logger = new Logger(EnrichmentService.name);
  private readonly config: SyncConfig;

  constructor(
    config: ConfigService,
    private readonly apiFootball: ApiFootballService,
    private readonly ingestion: IngestionService,
    private readonly dataSource: DataSource,
  ) {
    this.config = config.getOrThrow<SyncConfig>('sync');
  }

  // ---------------------------------------------------------------------------
  // Pendientes

  /** Partidos terminados de las seis ligas a los que les faltan los detalles. */
  private async pendingDetails(): Promise<{ id: number; apiId: number }[]> {
    const rows = await this.dataSource.query<{ id: number; apiId: number }[]>(
      `SELECT f.id, f.api_football_id AS apiId
       FROM fixtures f
       JOIN competitions c ON c.id = f.competition_id AND c.is_catalog = 1
       WHERE f.status_short IN (?)
         AND (f.details_fetched_at IS NULL
              OR (f.details_fetched_at < f.kickoff_at + INTERVAL 1 DAY
                  AND NOT EXISTS (SELECT 1 FROM fixture_team_stats s WHERE s.fixture_id = f.id)))
       ORDER BY f.kickoff_at DESC, f.id DESC`,
      [[...FINISHED_STATUSES]],
    );
    return rows.map((r) => ({ id: Number(r.id), apiId: Number(r.apiId) }));
  }

  /**
   * Equipos de la temporada actual de las seis ligas, con esa temporada y la
   * anterior. La actual se refresca cada SYNC_ENRICHMENT_TEAM_REFRESH_HOURS.
   */
  private async pendingTeamSeasons(now: Date): Promise<TeamSeasonTodo[]> {
    const teams = await this.dataSource.query<
      { teamId: number; teamApiId: number; year: number }[]
    >(
      `SELECT DISTINCT t.id AS teamId, t.api_football_id AS teamApiId, s.year
       FROM fixtures f
       JOIN seasons s ON s.id = f.season_id AND s.is_current = 1
       JOIN competitions c ON c.id = f.competition_id AND c.is_catalog = 1
       JOIN teams t ON t.id IN (f.home_team_id, f.away_team_id)`,
    );
    const fetched = await this.dataSource.getRepository(TeamSeasonFetch).find();
    const fetchedAt = new Map(
      fetched.map((f) => [`${f.teamId}:${f.season}`, f.fetchedAt]),
    );
    const todo: TeamSeasonTodo[] = [];
    const seen = new Set<string>();
    for (const t of teams) {
      const year = Number(t.year);
      for (const season of [year, year - 1]) {
        const key = `${t.teamId}:${season}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const isCurrent = season === year;
        if (
          needsTeamSeasonFetch(
            fetchedAt.get(key) ?? null,
            isCurrent,
            this.config.enrichment.teamRefreshHours,
            now,
          )
        ) {
          todo.push({
            teamId: Number(t.teamId),
            teamApiId: Number(t.teamApiId),
            season,
            isCurrent,
          });
        }
      }
    }
    // Primero la temporada actual (forma reciente), luego la anterior.
    return todo.sort((a, b) => Number(b.isCurrent) - Number(a.isCurrent));
  }

  /** Pares de equipos de los partidos próximos (ventana de predicciones previas). */
  private async pendingPairs(now: Date): Promise<PairTodo[]> {
    const to = new Date(
      now.getTime() + this.config.predictions.windowHours * HOUR_MS,
    );
    const rows = await this.dataSource.query<
      {
        teamAId: number;
        teamBId: number;
        teamAApiId: number;
        teamBApiId: number;
        fetchedAt: Date | null;
        latestMeeting: Date | null;
      }[]
    >(
      `SELECT p.teamAId, p.teamBId, ta.api_football_id AS teamAApiId, tb.api_football_id AS teamBApiId,
              h.fetched_at AS fetchedAt,
              (SELECT MAX(m.kickoff_at) FROM fixtures m
                WHERE m.status_short IN (?)
                  AND LEAST(m.home_team_id, m.away_team_id) = p.teamAId
                  AND GREATEST(m.home_team_id, m.away_team_id) = p.teamBId) AS latestMeeting
       FROM (SELECT DISTINCT LEAST(f.home_team_id, f.away_team_id) AS teamAId,
                             GREATEST(f.home_team_id, f.away_team_id) AS teamBId
             FROM fixtures f
             JOIN competitions c ON c.id = f.competition_id AND c.is_catalog = 1
             WHERE f.status_short IN (?) AND f.kickoff_at > ? AND f.kickoff_at <= ?) p
       JOIN teams ta ON ta.id = p.teamAId
       JOIN teams tb ON tb.id = p.teamBId
       LEFT JOIN head_to_head_fetches h ON h.team_a_id = p.teamAId AND h.team_b_id = p.teamBId`,
      [[...FINISHED_STATUSES], [...NOT_STARTED_STATUSES], now, to],
    );
    return rows
      .filter((r) =>
        needsHeadToHeadRefresh(
          r.fetchedAt ? new Date(r.fetchedAt) : null,
          r.latestMeeting ? new Date(r.latestMeeting) : null,
        ),
      )
      .map((r) => ({
        teamAId: Number(r.teamAId),
        teamBId: Number(r.teamBId),
        teamAApiId: Number(r.teamAApiId),
        teamBApiId: Number(r.teamBApiId),
      }));
  }

  /** Pendiente, estimación y presupuesto de hoy (para /api/sync/status). */
  async plan(): Promise<EnrichmentPlan> {
    const now = new Date();
    const [details, teamSeasons, pairs] = await Promise.all([
      this.pendingDetails(),
      this.pendingTeamSeasons(now),
      this.pendingPairs(now),
    ]);
    const backlog = {
      detailsFixtures: details.length,
      teamSeasons: teamSeasons.length,
      headToHeadPairs: pairs.length,
    };
    const estimate = estimateRequests(backlog, await this.estimateLookups());
    let remaining: number | null = null;
    try {
      remaining = await this.apiFootball.getRemainingToday();
    } catch {
      // /status no es indispensable para el plan.
    }
    const reserve = this.config.enrichment.reserveRequests;
    const budget =
      remaining === null ? null : availableBudget(remaining, reserve);
    return {
      backlog,
      estimate,
      remainingToday: remaining,
      reserve,
      budgetToday: budget,
      fitsToday: budget === null ? null : estimate.total <= budget,
    };
  }

  /**
   * Tope de /leagues para competiciones nuevas: mientras no se haya pedido nunca
   * a un equipo (primera vez), se estima en 60; después, en 5.
   */
  private async estimateLookups(): Promise<number> {
    const any = await this.dataSource.getRepository(TeamSeasonFetch).count();
    return any ? 5 : 60;
  }

  // ---------------------------------------------------------------------------
  // Corrida

  async run(): Promise<EnrichmentResult> {
    const now = new Date();
    const remainingBefore = await this.apiFootball.getRemainingToday();
    const budget = new RequestBudget(
      availableBudget(remainingBefore, this.config.enrichment.reserveRequests),
    );
    const startCalls = this.apiFootball.realRequestCount;
    const spent = () => this.apiFootball.realRequestCount - startCalls;

    const result: EnrichmentResult = {
      status: 'success',
      requestsSpent: 0,
      budget: budget.total,
      remainingBefore,
      headToHead: { pairs: 0, fixtures: { created: 0, updated: 0 } },
      teamFixtures: { teamSeasons: 0, fixtures: { created: 0, updated: 0 } },
      details: {
        requests: 0,
        fixtures: 0,
        withStatistics: 0,
        lineups: 0,
        events: 0,
      },
      newCompetitions: [],
      excludedSkipped: 0,
      purged: await purgeExcludedCompetitions(this.dataSource.manager),
      skippedGroups: [],
      pendingAfter: { detailsFixtures: 0, teamSeasons: 0, headToHeadPairs: 0 },
      message: null,
    };
    if (budget.total <= 0) {
      result.status = 'skipped';
      result.message = `Quedan ${remainingBefore} solicitudes; la reserva para la sincronización normal es de ${this.config.enrichment.reserveRequests}.`;
      return result;
    }

    const absorb = (s: StoreSummary, into: StoreSummary['fixtures']) => {
      into.created += s.fixtures.created;
      into.updated += s.fixtures.updated;
      result.excludedSkipped += s.excluded;
      result.newCompetitions.push(...s.newCompetitions);
      result.skippedGroups.push(...s.skipped);
    };
    let outOfBudget = false;

    // Si algo falla a la mitad, lo ya guardado se queda (la siguiente corrida
    // sigue desde ahí) y la corrida registra lo gastado hasta ese momento.
    try {
      // 1. Historial entre equipos de los partidos próximos.
      for (const p of await this.pendingPairs(now)) {
        if (!budget.canSpend(spent(), 1 + LOOKUP_SLACK)) {
          outOfBudget = true;
          break;
        }
        const res = await this.apiFootball.getHeadToHead(
          p.teamAApiId,
          p.teamBApiId,
          H2H_LAST,
        );
        absorb(
          await this.ingestion.storeFixtureItems(res.data.response),
          result.headToHead.fixtures,
        );
        await this.dataSource.getRepository(HeadToHeadFetch).upsert(
          {
            teamAId: p.teamAId,
            teamBId: p.teamBId,
            fetchedAt: new Date(),
            fixtures: res.data.response.length,
          },
          ['teamAId', 'teamBId'],
        );
        result.headToHead.pairs++;
      }

      // 2. Partidos de cada equipo en todas las competiciones.
      if (!outOfBudget) {
        for (const t of await this.pendingTeamSeasons(now)) {
          if (!budget.canSpend(spent(), 1 + LOOKUP_SLACK)) {
            outOfBudget = true;
            break;
          }
          const res = await this.apiFootball.getTeamFixtures(
            t.teamApiId,
            t.season,
          );
          absorb(
            await this.ingestion.storeFixtureItems(res.data.response),
            result.teamFixtures.fixtures,
          );
          await this.dataSource.getRepository(TeamSeasonFetch).upsert(
            {
              teamId: t.teamId,
              season: t.season,
              fetchedAt: new Date(),
              fixtures: res.data.response.length,
            },
            ['teamId', 'season'],
          );
          result.teamFixtures.teamSeasons++;
        }
      }

      // 3. Estadísticas, alineaciones y eventos (del más reciente al más antiguo).
      if (!outOfBudget) {
        const pending = await this.pendingDetails();
        for (let i = 0; i < pending.length; i += MAX_IDS_PER_REQUEST) {
          if (!budget.canSpend(spent(), 1)) {
            outOfBudget = true;
            break;
          }
          const chunk = pending.slice(i, i + MAX_IDS_PER_REQUEST);
          const res = await this.apiFootball.getFixturesByIds(
            chunk.map((f) => f.apiId),
          );
          const stored = await this.storeDetails(chunk, res.data.response);
          result.details.requests++;
          result.details.fixtures += chunk.length;
          result.details.withStatistics += stored.withStatistics;
          result.details.lineups += stored.lineups;
          result.details.events += stored.events;
          if (result.details.requests % 25 === 0) {
            this.logger.log(
              `Detalles: ${result.details.fixtures} de ${pending.length} partidos`,
            );
          }
        }
      }
    } catch (err) {
      result.status = 'error';
      result.message = err instanceof Error ? err.message : String(err);
      this.logger.error(`Descarga de datos extra: ${result.message}`);
    }

    result.requestsSpent = spent();
    result.newCompetitions = [...new Set(result.newCompetitions)];
    const after = await this.plan();
    result.pendingAfter = after.backlog;
    if (outOfBudget && result.status !== 'error') {
      result.status = 'partial';
      result.message = `Se alcanzó el presupuesto de hoy (${budget.total} solicitudes sin tocar la reserva); se reanuda en la siguiente corrida.`;
    }
    return result;
  }

  /**
   * Guarda estadísticas, alineaciones y eventos de un lote. Reemplaza lo que
   * hubiera de esos partidos y los marca a todos, aunque la API no traiga datos
   * de alguno:
   * - final (descarga de datos extra, partido terminado): details_fetched_at.
   * - partial (tarea live, antes o durante el partido): live_details_at. No toca
   *   details_fetched_at, así la descarga de datos extra hace la versión
   *   definitiva cuando el partido termina.
   */
  async storeDetails(
    chunk: { id: number; apiId: number }[],
    items: ApiFixtureItem[],
    mode: 'final' | 'partial' = 'final',
  ): Promise<{ withStatistics: number; lineups: number; events: number }> {
    const ids = chunk.map((f) => f.id);
    const fixtures = await this.dataSource.getRepository(Fixture).find({
      select: {
        id: true,
        apiFootballId: true,
        homeTeamId: true,
        awayTeamId: true,
      },
      where: { id: In(ids) },
    });
    const byApiId = new Map(fixtures.map((f) => [f.apiFootballId, f]));
    const out = { withStatistics: 0, lineups: 0, events: 0 };

    await this.dataSource.transaction(async (m: EntityManager) => {
      await m.delete(FixtureTeamStats, { fixtureId: In(ids) });
      await m.delete(FixtureLineup, { fixtureId: In(ids) }); // borra jugadores en cascada
      await m.delete(FixtureEvent, { fixtureId: In(ids) });

      for (const item of items) {
        const f = byApiId.get(item.fixture.id);
        if (!f) continue;
        // Equipo de API-Football → teams.id, según local y visitante del partido.
        const teamOf = new Map([
          [item.teams.home.id, f.homeTeamId],
          [item.teams.away.id, f.awayTeamId],
        ]);

        const stats = (item.statistics ?? []).filter(
          (s) => teamOf.has(s.team.id) && s.statistics?.length,
        );
        if (stats.length) {
          await m.insert(
            FixtureTeamStats,
            stats.map((s) => ({
              fixtureId: f.id,
              teamId: teamOf.get(s.team.id)!,
              isHome: s.team.id === item.teams.home.id,
              ...parseTeamStatistics(s.statistics),
            })),
          );
          out.withStatistics++;
        }

        for (const lineup of item.lineups ?? []) {
          const l = parseLineup(lineup);
          const teamId = teamOf.get(l.teamApiId);
          if (teamId === undefined) continue;
          const saved = await m.insert(FixtureLineup, {
            fixtureId: f.id,
            teamId,
            formation: l.formation,
            coachApiId: l.coachApiId,
            coachName: l.coachName,
          });
          const lineupId = Number(saved.identifiers[0].id);
          if (l.players.length) {
            await m.insert(
              FixtureLineupPlayer,
              l.players.map((p) => ({ ...p, lineupId })),
            );
          }
          out.lineups++;
        }

        const events = (item.events ?? []).map((e, i) => parseEvent(e, i));
        if (events.length) {
          await m.insert(
            FixtureEvent,
            events.map(({ teamApiId, ...e }) => ({
              ...e,
              fixtureId: f.id,
              teamId:
                teamApiId === null ? null : (teamOf.get(teamApiId) ?? null),
            })),
          );
          out.events += events.length;
        }
      }

      // updated_at = updated_at: marcar los detalles no es un resultado nuevo.
      // Si cambiara updated_at, las predicciones guardadas se darían por vencidas
      // (reuse-rules.ts) y se recalcularían todas.
      await m.query(
        `UPDATE fixtures SET ${mode === 'final' ? 'details_fetched_at' : 'live_details_at'} = ?, updated_at = updated_at WHERE id IN (?)`,
        [new Date(), ids],
      );
    });
    return out;
  }
}
