import {
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnApplicationShutdown,
} from '@nestjs/common';
import { SUPPORTED_LEAGUES } from '../football/leagues.catalog';
import { MEXICO_TZ } from '../football/timezone.util';
import { JournalService } from '../journal/journal.service';
import { ModelServiceClient } from '../predictions/model-service.client';
import { filterHistorical } from './historical-filter';
import {
  DISAGREEMENT_GROUPS,
  type LiveMatch,
  MIN_LIVE_MATCHES,
  disagreement,
  liveBlock,
  liveCalibration,
  weeklySeries,
} from './performance-live';
import { PERFORMANCE_DEFINITIONS } from './performance.definitions';
import type {
  HistoricalStatus,
  PerformanceResponse,
} from './performance.types';

/** Cada cuánto se vuelve a pedir /performance al servicio de modelos. */
export const HISTORICAL_REFRESH_MS = 6 * 60 * 60 * 1000;
/** Sin datos en caché, una petición vuelve a intentarlo como mucho una vez por minuto. */
export const HISTORICAL_RETRY_MS = 60 * 1000;

interface Cache {
  data: Record<string, unknown> | null;
  fetchedAt: Date | null;
  lastAttemptAt: Date | null;
  error: string | null;
}

@Injectable()
export class PerformanceService
  implements OnApplicationBootstrap, OnApplicationShutdown
{
  private readonly logger = new Logger(PerformanceService.name);
  private cache: Cache = {
    data: null,
    fetchedAt: null,
    lastAttemptAt: null,
    error: null,
  };
  private inFlight: Promise<void> | null = null;
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly model: ModelServiceClient,
    private readonly journal: JournalService,
  ) {}

  /** Al arrancar se pide una vez (sin esperar) y luego cada 6 horas. */
  onApplicationBootstrap(): void {
    void this.refreshHistorical();
    this.timer = setInterval(
      () => void this.refreshHistorical(),
      HISTORICAL_REFRESH_MS,
    );
    this.timer.unref?.();
  }

  onApplicationShutdown(): void {
    if (this.timer) clearInterval(this.timer);
  }

  /**
   * Pide /performance y lo guarda. Si falla, se conserva la copia anterior
   * (marcada como vieja) y el motivo. Nunca lanza.
   */
  refreshHistorical(): Promise<void> {
    this.inFlight ??= (async () => {
      this.cache.lastAttemptAt = new Date();
      try {
        const data = await this.model.getPerformance();
        this.cache = {
          ...this.cache,
          data,
          fetchedAt: new Date(),
          error: null,
        };
        this.logger.log('Evaluación histórica del modelo actualizada.');
      } catch (err) {
        this.cache.error = err instanceof Error ? err.message : String(err);
        this.logger.warn(
          `No se pudo leer /performance del servicio de modelos: ${this.cache.error}`,
        );
      } finally {
        this.inFlight = null;
      }
    })();
    return this.inFlight;
  }

  private async historical(): Promise<{
    data: Record<string, unknown> | null;
    status: HistoricalStatus;
  }> {
    const c = this.cache;
    const retryDue =
      !c.lastAttemptAt ||
      Date.now() - c.lastAttemptAt.getTime() >= HISTORICAL_RETRY_MS;
    if (!c.data && retryDue) await this.refreshHistorical();
    const now = this.cache;
    return {
      data: now.data,
      status: {
        available: now.data !== null,
        stale: now.data !== null && now.error !== null,
        reason: now.data
          ? now.error
            ? `Copia del ${now.fetchedAt!.toISOString()}; la última actualización falló: ${now.error}`
            : null
          : `El servicio de modelos no respondió: ${now.error ?? 'sin datos todavía'}`,
        fetchedAt: now.fetchedAt?.toISOString() ?? null,
        lastAttemptAt: now.lastAttemptAt?.toISOString() ?? null,
        refreshEveryHours: HISTORICAL_REFRESH_MS / 3_600_000,
      },
    };
  }

  async get(league?: number): Promise<PerformanceResponse> {
    const [hist, entries] = await Promise.all([
      this.historical(),
      this.journal.entries({ league }),
    ]);

    const graded: LiveMatch[] = [];
    for (const e of entries) {
      if (e.metricsGroup !== 'finished' || e.result === null) continue;
      graded.push({
        leagueId: e.league.id,
        kickoffAt: new Date(e.kickoffAt),
        model: e.model,
        market: e.market
          ? { home: e.market.home, draw: e.market.draw, away: e.market.away }
          : null,
        outcome: e.result,
      });
    }

    const leagues = SUPPORTED_LEAGUES.filter(
      (l) => league === undefined || l.apiFootballId === league,
    ).map((l) => ({
      league: { id: l.apiFootballId, name: l.name },
      ...liveBlock(graded.filter((m) => m.leagueId === l.apiFootballId)),
    }));
    const total = liveBlock(graded);
    const firstForecast = entries
      .map((e) => e.forecastAt)
      .sort()
      .at(0);

    return {
      filters: { league: league ?? null },
      generatedAt: new Date().toISOString(),
      historical: hist.data ? filterHistorical(hist.data, league) : null,
      historicalStatus: hist.status,
      live: {
        since: firstForecast ?? null,
        forecasts: entries.length,
        graded: total.graded,
        withMarket: total.withMarket,
        withoutMarket: total.withoutMarket,
        pending: entries.filter((e) => e.metricsGroup === 'pending').length,
        excluded: entries.filter((e) => e.metricsGroup === 'excluded').length,
        minMatches: MIN_LIVE_MATCHES,
        lowSample: total.lowSample,
        warning: total.warning,
        total,
        leagues,
        weekly: {
          timeZone: MEXICO_TZ,
          weeks: weeklySeries(graded),
        },
        disagreement: {
          groupsDefinition: DISAGREEMENT_GROUPS.map((g) => ({ ...g })),
          ...disagreement(graded),
        },
        calibration: liveCalibration(graded),
        marketsSummary: {
          url: `/api/journal/markets/summary${league ? `?league=${league}` : ''}`,
          note: 'Resumen de los mercados nuevos (córners, tiros, tarjetas, primer tiempo…) de la bitácora de mercados; se pide aparte.',
        },
      },
      definitions: PERFORMANCE_DEFINITIONS,
    };
  }
}
