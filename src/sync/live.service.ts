import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import {
  ApiFootballService,
  MAX_IDS_PER_REQUEST,
} from '../api-football/api-football.service';
import { ApiFixtureItem } from '../api-football/models';
import { SyncConfig } from '../config/configuration';
import { EnrichmentService } from '../enrichment/enrichment.service';
import { Fixture } from '../football/entities/fixture.entity';
import { FixtureResultEvents, isNewResult } from '../football/fixture-result';
import {
  LIVE_STATUSES,
  NOT_STARTED_STATUSES,
} from '../football/fixture-status';
import { SUPPORTED_LEAGUE_IDS } from '../football/leagues.catalog';
import {
  FixtureLiveState,
  isMeaningfulChange,
  lineupCheckDue,
  liveUpdate,
  liveWatchList,
  missingFromFeed,
  shouldPollLive,
} from './live-rules';
import { checkQuota } from './sync-rules';

const HOUR_MS = 3_600_000;

export interface LiveChange {
  fixtureId: number;
  apiFootballId: number;
  from: { status: string; goals: string };
  to: { status: string; goals: string; elapsed: number | null };
  justFinished: boolean;
}

export interface LiveTickResult {
  at: Date;
  /** Partidos vigilados (en juego o por empezar). */
  watched: number;
  /** false si no había nada que vigilar o no alcanzó la cuota: no se gastó nada. */
  polled: boolean;
  requests: number;
  /** Partidos que venían en /fixtures?live. */
  inFeed: number;
  /** Partidos pedidos por id porque dejaron de venir en el feed (casi siempre terminaron). */
  checkedById: number;
  /** Partidos con estadísticas, alineaciones y eventos parciales actualizados. */
  detailsUpdated: number;
  /** Próximos a los que les tocaba buscar alineaciones. */
  lineupsDue: number;
  /** Los que se buscaron en esta consulta (sin contar los que ya estaban en juego). */
  lineupsChecked: number;
  /** De esos, cuántos ya tienen las dos alineaciones. */
  lineupsPublished: number;
  /** Partidos a los que solo les cambió el minuto (se guarda, no se registra). */
  minuteUpdates: number;
  /** Cambios de estado o de marcador. */
  changes: LiveChange[];
  skippedReason: string | null;
}

/** Marcadores en vivo de las seis ligas del catálogo. */
@Injectable()
export class LiveService {
  private readonly logger = new Logger(LiveService.name);
  private readonly config: SyncConfig;

  constructor(
    config: ConfigService,
    private readonly apiFootball: ApiFootballService,
    @InjectRepository(Fixture)
    private readonly fixtures: Repository<Fixture>,
    private readonly enrichment: EnrichmentService,
    private readonly results: FixtureResultEvents,
  ) {
    this.config = config.getOrThrow<SyncConfig>('sync');
  }

  /**
   * Una consulta:
   * - Si hay partidos en juego o por empezar, pide /fixtures?live con las seis
   *   ligas y actualiza estado y marcador; luego pide por id los que están en
   *   juego para guardar estadísticas, alineaciones y eventos parciales. Los que
   *   estaban en juego y ya no vienen se piden por id una última vez.
   * - Desde 60 min antes del inicio, cada 15 min, busca las alineaciones de los
   *   próximos que aún no las tienen.
   * Sin nada de eso, no gasta solicitudes.
   */
  async tick(): Promise<LiveTickResult> {
    const now = new Date();
    const { leadMinutes, staleHours } = this.config.live;
    const result: LiveTickResult = {
      at: now,
      watched: 0,
      polled: false,
      requests: 0,
      inFeed: 0,
      checkedById: 0,
      detailsUpdated: 0,
      lineupsDue: 0,
      lineupsChecked: 0,
      lineupsPublished: 0,
      minuteUpdates: 0,
      changes: [],
      skippedReason: null,
    };

    const candidates = await this.fixtures
      .createQueryBuilder('f')
      .innerJoin('f.competition', 'c')
      .where('c.isCatalog = 1')
      .andWhere(
        '(f.statusShort IN (:...live) OR (f.statusShort IN (:...notStarted) AND f.kickoffAt <= :until))',
        {
          live: [...LIVE_STATUSES],
          notStarted: [...NOT_STARTED_STATUSES],
          until: new Date(now.getTime() + leadMinutes * 60_000),
        },
      )
      .andWhere('f.kickoffAt >= :since', {
        since: new Date(now.getTime() - staleHours * HOUR_MS),
      })
      .getMany();
    const watch = liveWatchList(candidates, now, leadMinutes, staleHours);
    result.watched = watch.length;
    const lineupsDue = await this.lineupsDue(now);
    result.lineupsDue = lineupsDue.length;
    if (!shouldPollLive(watch) && !lineupsDue.length) return result;

    const remaining = await this.apiFootball.getRemainingToday();
    const quota = checkQuota(remaining, this.config.minRemainingRequests);
    if (!quota.allowed) {
      result.skippedReason = quota.reason;
      return result;
    }

    result.polled = true;
    const calls = this.apiFootball.realRequestCount;
    /** Partidos cuyos detalles ya se pidieron en esta consulta. */
    const detailed = new Set<number>();

    if (shouldPollLive(watch)) {
      const feed = (
        await this.apiFootball.getLiveFixtures(SUPPORTED_LEAGUE_IDS)
      ).data.response;
      result.inFeed = feed.length;
      await this.apply(feed, result);

      // En juego: estadísticas, alineaciones y eventos parciales.
      const inPlay = await this.catalogRefs(feed.map((i) => i.fixture.id));
      await this.fetchDetails(inPlay, result, detailed);

      // Los que estaban en juego y ya no vienen (casi siempre terminaron):
      // estado y marcador final, y sus detalles parciales. La versión
      // definitiva la hace la descarga de datos extra.
      const missing = missingFromFeed(
        watch,
        new Set(feed.map((i) => i.fixture.id)),
      );
      result.checkedById = missing.length;
      await this.fetchDetails(
        missing.map((f) => ({ id: f.id, apiId: f.apiFootballId })),
        result,
        detailed,
      );
    }

    // Próximos sin alineaciones: se buscan cada 15 min desde 60 min antes.
    const pending = lineupsDue.filter((f) => !detailed.has(f.id));
    result.lineupsChecked = pending.length;
    if (pending.length) {
      await this.fetchDetails(pending, result, detailed);
      result.lineupsPublished = await this.countWithLineups(
        pending.map((f) => f.id),
      );
    }

    result.requests = this.apiFootball.realRequestCount - calls;
    return result;
  }

  /**
   * Pide /fixtures?ids= (hasta 20 por solicitud), actualiza estado y marcador, y
   * guarda estadísticas, alineaciones y eventos como parciales.
   */
  private async fetchDetails(
    refs: { id: number; apiId: number }[],
    result: LiveTickResult,
    detailed: Set<number>,
  ) {
    const todo = refs.filter((r) => !detailed.has(r.id));
    for (let i = 0; i < todo.length; i += MAX_IDS_PER_REQUEST) {
      const chunk = todo.slice(i, i + MAX_IDS_PER_REQUEST);
      const res = await this.apiFootball.getFixturesByIds(
        chunk.map((f) => f.apiId),
      );
      await this.apply(res.data.response, result);
      await this.enrichment.storeDetails(chunk, res.data.response, 'partial');
      chunk.forEach((f) => detailed.add(f.id));
      result.detailsUpdated += chunk.length;
    }
  }

  /** Partidos del catálogo con esos ids de API-Football. */
  private async catalogRefs(
    apiIds: number[],
  ): Promise<{ id: number; apiId: number }[]> {
    if (!apiIds.length) return [];
    const rows = await this.fixtures
      .createQueryBuilder('f')
      .innerJoin('f.competition', 'c')
      .select(['f.id', 'f.apiFootballId'])
      .where('c.isCatalog = 1')
      .andWhere('f.apiFootballId IN (:...apiIds)', { apiIds })
      .getMany();
    return rows.map((f) => ({ id: f.id, apiId: f.apiFootballId }));
  }

  /** Próximos sin las dos alineaciones a los que ya les toca buscarlas. */
  private async lineupsDue(
    now: Date,
  ): Promise<{ id: number; apiId: number }[]> {
    const { lineupsLeadMinutes, lineupsEveryMinutes, staleHours } =
      this.config.live;
    const rows = await this.fixtures.manager.query<
      {
        id: number;
        apiId: number;
        statusShort: string;
        kickoffAt: Date;
        liveDetailsAt: Date | null;
        lineups: string;
      }[]
    >(
      `SELECT f.id, f.api_football_id AS apiId, f.status_short AS statusShort,
              f.kickoff_at AS kickoffAt, f.live_details_at AS liveDetailsAt,
              (SELECT COUNT(*) FROM fixture_lineups l WHERE l.fixture_id = f.id) AS lineups
       FROM fixtures f
       JOIN competitions c ON c.id = f.competition_id AND c.is_catalog = 1
       WHERE f.status_short IN (?) AND f.kickoff_at <= ? AND f.kickoff_at >= ?`,
      [
        [...NOT_STARTED_STATUSES],
        new Date(now.getTime() + lineupsLeadMinutes * 60_000),
        new Date(now.getTime() - staleHours * HOUR_MS),
      ],
    );
    return rows
      .filter((r) =>
        lineupCheckDue(
          {
            statusShort: r.statusShort,
            kickoffAt: new Date(r.kickoffAt),
            lineups: Number(r.lineups),
            lastCheckAt: r.liveDetailsAt ? new Date(r.liveDetailsAt) : null,
          },
          now,
          lineupsLeadMinutes,
          lineupsEveryMinutes,
          staleHours,
        ),
      )
      .map((r) => ({ id: Number(r.id), apiId: Number(r.apiId) }));
  }

  private async countWithLineups(ids: number[]): Promise<number> {
    const rows = await this.fixtures.manager.query<{ n: string }[]>(
      `SELECT COUNT(*) AS n FROM (
         SELECT fixture_id FROM fixture_lineups WHERE fixture_id IN (?)
         GROUP BY fixture_id HAVING COUNT(*) >= 2) x`,
      [ids],
    );
    return Number(rows[0]?.n ?? 0);
  }

  /** Guarda lo que cambió de los partidos del catálogo que vienen en `items`. */
  private async apply(items: ApiFixtureItem[], result: LiveTickResult) {
    if (!items.length) return;
    const rows = await this.fixtures
      .createQueryBuilder('f')
      .innerJoinAndSelect('f.competition', 'c')
      .where('c.isCatalog = 1')
      .andWhere('f.apiFootballId IN (:...ids)', {
        ids: items.map((i) => i.fixture.id),
      })
      .getMany();
    const byApiId = new Map(rows.map((f) => [f.apiFootballId, f]));
    const now = new Date();

    for (const item of items) {
      const f = byApiId.get(item.fixture.id);
      if (!f) continue;
      const before = stateOf(f);
      const u = liveUpdate(before, item);
      if (!u.changed.length) {
        // Sin cambios: solo se anota que se revisó.
        await this.fixtures.update(
          { id: In([f.id]) },
          { liveUpdatedAt: now, updatedAt: () => 'updated_at' },
        );
        continue;
      }
      await this.fixtures.update(f.id, { ...u.state, liveUpdatedAt: now });
      if (isNewResult(before, u.state)) {
        this.results.resultSaved(f.competition.apiFootballId);
      }
      if (!isMeaningfulChange(u.changed)) {
        result.minuteUpdates++;
        continue;
      }
      result.changes.push({
        fixtureId: f.id,
        apiFootballId: f.apiFootballId,
        from: { status: before.statusShort, goals: goals(before) },
        to: {
          status: u.state.statusShort,
          goals: goals(u.state),
          elapsed: u.state.elapsed,
        },
        justFinished: u.justFinished,
      });
      if (u.justFinished) {
        this.logger.log(
          `Partido ${f.id} terminó (${u.state.statusShort} ${goals(u.state)}); la descarga de datos extra traerá sus estadísticas`,
        );
      }
    }
  }
}

function stateOf(f: Fixture): FixtureLiveState {
  return {
    statusShort: f.statusShort,
    elapsed: f.elapsed,
    elapsedExtra: f.elapsedExtra,
    homeGoals: f.homeGoals,
    awayGoals: f.awayGoals,
    halftimeHome: f.halftimeHome,
    halftimeAway: f.halftimeAway,
    fulltimeHome: f.fulltimeHome,
    fulltimeAway: f.fulltimeAway,
    extratimeHome: f.extratimeHome,
    extratimeAway: f.extratimeAway,
    penaltyHome: f.penaltyHome,
    penaltyAway: f.penaltyAway,
  };
}

const goals = (s: FixtureLiveState) =>
  `${s.homeGoals ?? '-'}-${s.awayGoals ?? '-'}`;
