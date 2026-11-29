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
import { Fixture } from '../football/entities/fixture.entity';
import {
  LIVE_STATUSES,
  NOT_STARTED_STATUSES,
} from '../football/fixture-status';
import { SUPPORTED_LEAGUE_IDS } from '../football/leagues.catalog';
import {
  FixtureLiveState,
  isMeaningfulChange,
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
  ) {
    this.config = config.getOrThrow<SyncConfig>('sync');
  }

  /**
   * Una consulta: si hay partidos en juego o por empezar, pide /fixtures?live
   * con las seis ligas y actualiza lo que cambió; los que estaban en juego y ya
   * no vienen se piden por id una última vez. Sin partidos, no gasta nada.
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
    if (!shouldPollLive(watch)) return result;

    const remaining = await this.apiFootball.getRemainingToday();
    const quota = checkQuota(remaining, this.config.minRemainingRequests);
    if (!quota.allowed) {
      result.skippedReason = quota.reason;
      return result;
    }

    result.polled = true;
    const calls = this.apiFootball.realRequestCount;
    const feed = (await this.apiFootball.getLiveFixtures(SUPPORTED_LEAGUE_IDS))
      .data.response;
    result.inFeed = feed.length;
    await this.apply(feed, result);

    const missing = missingFromFeed(
      watch,
      new Set(feed.map((i) => i.fixture.id)),
    );
    for (let i = 0; i < missing.length; i += MAX_IDS_PER_REQUEST) {
      const chunk = missing.slice(i, i + MAX_IDS_PER_REQUEST);
      const res = await this.apiFootball.getFixturesByIds(
        chunk.map((f) => f.apiFootballId),
      );
      result.checkedById += chunk.length;
      await this.apply(res.data.response, result);
    }
    result.requests = this.apiFootball.realRequestCount - calls;
    return result;
  }

  /** Guarda lo que cambió de los partidos del catálogo que vienen en `items`. */
  private async apply(items: ApiFixtureItem[], result: LiveTickResult) {
    if (!items.length) return;
    const rows = await this.fixtures
      .createQueryBuilder('f')
      .innerJoin('f.competition', 'c')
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
