import {
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnApplicationShutdown,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SchedulerRegistry } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, Repository } from 'typeorm';
import { ApiFootballService } from '../api-football/api-football.service';
import { SyncConfig } from '../config/configuration';
import { Fixture } from '../football/entities/fixture.entity';
import { NOT_STARTED_STATUSES } from '../football/fixture-status';
import { MEXICO_TZ } from '../football/timezone.util';
import {
  SUPPORTED_LEAGUES,
  SUPPORTED_LEAGUE_IDS,
} from '../football/leagues.catalog';
import { EUROPEAN_CUP_IDS } from '../football/european-cups.catalog';
import { IngestionService } from '../ingestion/ingestion.service';
import { EnrichmentService } from '../enrichment/enrichment.service';
import { StandingsService } from '../standings/standings.service';
import { LiveService, LiveTickResult } from './live.service';
import { OddsService } from '../odds/odds.service';
import { PreMatchPrediction } from '../predictions/entities/pre-match-prediction.entity';
import { PredictionsService } from '../predictions/predictions.service';
import { MarketJournalService } from '../predictions/market-journal.service';
import {
  SYNC_TASKS,
  SyncRun,
  SyncStatus,
  SyncTask,
  SyncTrigger,
} from './entities/sync-run.entity';
import {
  Mutex,
  TaskLock,
  checkQuota,
  delayUntilDailyRun,
  delayUntilNextRun,
  nextDailySlot,
  selectUpcomingFixtures,
  upcomingWindow,
} from './sync-rules';

const MINUTE_MS = 60_000;
const INIT_TIMER = 'sync:init';

/** Lo que una tarea deja en su fila de sync_runs al terminar. */
type TaskOutcome = Pick<
  SyncRun,
  | 'status'
  | 'requestsSpent'
  | 'fixturesCreated'
  | 'fixturesUpdated'
  | 'predictionsSaved'
  | 'oddsSnapshotsSaved'
  | 'error'
  | 'details'
>;

export type RunRequestResult =
  | { started: true; run: SyncRun; done: Promise<SyncRun> }
  | { started: false; runningSince: Date | null };

interface LeagueSyncResult {
  league: number;
  season: number | null;
  status: 'ok' | 'error';
  created?: number;
  updated?: number;
  /** Resultados nuevos guardados (invalidan la simulación de Escenarios de la liga). */
  newResults?: number;
  error?: string;
  /** "downloaded": se descargó la tabla; "fresh": tenía menos de 3 h; si no, el error. */
  standings?: string;
}

@Injectable()
export class SyncService
  implements OnApplicationBootstrap, OnApplicationShutdown
{
  private readonly logger = new Logger(SyncService.name);
  private readonly config: SyncConfig;
  private readonly locks: Record<SyncTask, TaskLock> = {
    fixtures: new TaskLock(),
    predictions: new TaskLock(),
    odds: new TaskLock(),
    enrichment: new TaskLock(),
    live: new TaskLock(),
  };
  /** La tarea live y la sincronización de partidos no se enciman. */
  private readonly liveMutex = new Mutex();
  /** Última consulta en vivo (también las que no se registran en sync_runs). */
  private liveLast: (LiveTickResult & { recordedRunId: number | null }) | null =
    null;
  /** Consultas en vivo del día UTC, desde que arrancó el proceso. */
  private liveToday = { utcDay: '', ticks: 0, polls: 0, requests: 0 };
  /** La sincronización de partidos y la descarga de datos extra no se enciman. */
  private readonly writeMutex = new Mutex();
  private readonly nextRunAt: Record<SyncTask, Date | null> = {
    fixtures: null,
    predictions: null,
    odds: null,
    enrichment: null,
    live: null,
  };
  private shuttingDown = false;

  constructor(
    config: ConfigService,
    private readonly scheduler: SchedulerRegistry,
    private readonly ingestion: IngestionService,
    private readonly apiFootball: ApiFootballService,
    private readonly predictions: PredictionsService,
    private readonly marketJournal: MarketJournalService,
    private readonly odds: OddsService,
    private readonly enrichment: EnrichmentService,
    private readonly live: LiveService,
    private readonly standings: StandingsService,
    private readonly dataSource: DataSource,
    @InjectRepository(SyncRun)
    private readonly runs: Repository<SyncRun>,
    @InjectRepository(Fixture)
    private readonly fixtures: Repository<Fixture>,
    @InjectRepository(PreMatchPrediction)
    private readonly preMatch: Repository<PreMatchPrediction>,
  ) {
    this.config = config.getOrThrow<SyncConfig>('sync');
  }

  /** No espera a nada: la puesta al día corre en segundo plano mientras la API arranca. */
  onApplicationBootstrap(): void {
    void this.startScheduling();
  }

  onApplicationShutdown(): void {
    this.shuttingDown = true;
    if (this.scheduler.doesExist('timeout', INIT_TIMER)) {
      this.scheduler.deleteTimeout(INIT_TIMER);
    }
    for (const task of SYNC_TASKS) this.clearTimer(task);
  }

  /**
   * Programa las tareas leyendo sync_runs. Si la base de datos todavía no
   * responde (o falta la migración), lo reintenta cada minuto en vez de dejar
   * el backend sin tareas.
   */
  private async startScheduling(): Promise<void> {
    try {
      await this.initSchedules();
    } catch (err) {
      this.logger.error(
        `No se pudieron programar las tareas; se reintenta en 1 min: ${errorMessage(err)}`,
      );
      if (this.shuttingDown) return;
      if (this.scheduler.doesExist('timeout', INIT_TIMER)) {
        this.scheduler.deleteTimeout(INIT_TIMER);
      }
      this.scheduler.addTimeout(
        INIT_TIMER,
        setTimeout(() => {
          this.scheduler.deleteTimeout(INIT_TIMER);
          void this.startScheduling();
        }, MINUTE_MS),
      );
    }
  }

  private intervalMs(task: Exclude<SyncTask, 'odds'>): number {
    if (task === 'live') return this.config.live.intervalSeconds * 1000;
    return this.config[task].intervalMinutes * MINUTE_MS;
  }

  /** Al arrancar: 0 si toca ponerse al día; si no, lo que falta para la siguiente. */
  private initialDelay(task: SyncTask, lastSuccessAt: Date | null): number {
    const now = new Date();
    // Live arranca de inmediato: sin partidos en juego no gasta nada.
    if (task === 'live') return 0;
    if (task === 'odds') {
      return delayUntilDailyRun(
        lastSuccessAt,
        this.config.odds.hour,
        MEXICO_TZ,
        now,
      );
    }
    return delayUntilNextRun(lastSuccessAt, this.intervalMs(task), now);
  }

  /** Después de una corrida programada que empezó en `firedAt`. */
  private nextDelay(task: SyncTask, firedAt: number): number {
    const now = new Date();
    if (task === 'odds') {
      return (
        nextDailySlot(now, this.config.odds.hour, MEXICO_TZ).getTime() -
        now.getTime()
      );
    }
    return Math.max(0, firedAt + this.intervalMs(task) - now.getTime());
  }

  /**
   * Lanza una tarea fuera de su horario. No mueve la siguiente corrida programada.
   * Si la tarea ya está corriendo, no hace nada y regresa started: false.
   */
  async requestRun(
    task: SyncTask,
    trigger: SyncTrigger,
  ): Promise<RunRequestResult> {
    if (task === 'live') {
      const row = await this.runLive(trigger);
      if (row === 'busy' || row === null) {
        const busy = this.locks.live.isRunning
          ? this.locks.live
          : this.locks.fixtures;
        return { started: false, runningSince: busy.runningSince };
      }
      return { started: true, run: row, done: Promise.resolve(row) };
    }
    const lock = this.locks[task];
    if (lock.isRunning) {
      return { started: false, runningSince: lock.runningSince };
    }
    let resolveRow!: (row: SyncRun) => void;
    const rowReady = new Promise<SyncRun>((r) => (resolveRow = r));
    const result = lock.run(() => this.execute(task, trigger, resolveRow));
    // Otra llamada pudo tomar el candado entre la revisión y run().
    const first = await Promise.race([
      rowReady.then((row) => ({ row })),
      result.then((r) => ({ result: r })),
    ]);
    if ('result' in first && !first.result.ran) {
      return { started: false, runningSince: lock.runningSince };
    }
    const run = 'row' in first ? first.row : await rowReady;
    const done = result.then((r) => (r.ran ? r.value : run));
    return { started: true, run, done };
  }

  // ---------------------------------------------------------------------------
  // Programación

  private async initSchedules(): Promise<void> {
    // Corridas que quedaron a medias porque el proceso se detuvo.
    const stale = await this.runs.update(
      { status: 'running' },
      {
        status: 'error',
        finishedAt: new Date(),
        error: 'Interrumpida: el backend se detuvo antes de que terminara.',
      },
    );
    if (stale.affected) {
      this.logger.warn(
        `${stale.affected} corridas en curso marcadas como interrumpidas`,
      );
    }

    for (const task of SYNC_TASKS) {
      if (!this.config[task].enabled) {
        this.logger.log(`Tarea ${task} desactivada en .env`);
        continue;
      }
      const last = await this.lastSuccessfulRun(task);
      const delay = this.initialDelay(task, last?.startedAt ?? null);
      if (delay === 0) {
        this.logger.log(
          `Tarea ${task}: ${last ? `última corrida exitosa ${last.startedAt.toISOString()}` : 'nunca ha corrido'}; se ejecuta ahora`,
        );
      }
      this.schedule(task, delay, delay === 0 ? 'startup' : 'schedule');
    }
  }

  private timerName(task: SyncTask): string {
    return `sync:${task}`;
  }

  private clearTimer(task: SyncTask): void {
    const name = this.timerName(task);
    if (this.scheduler.doesExist('timeout', name)) {
      this.scheduler.deleteTimeout(name); // también hace clearTimeout
    }
    this.nextRunAt[task] = null;
  }

  private schedule(task: SyncTask, delayMs: number, trigger: SyncTrigger) {
    if (this.shuttingDown) return;
    this.clearTimer(task);
    const at = new Date(Date.now() + delayMs);
    const timer = setTimeout(() => void this.onTimer(task, trigger), delayMs);
    this.scheduler.addTimeout(this.timerName(task), timer);
    this.nextRunAt[task] = at;
    if (delayMs > 0 && task !== 'live') {
      this.logger.log(`Tarea ${task}: siguiente corrida ${at.toISOString()}`);
    }
  }

  /** Nunca lanza: cualquier error queda en el log y en sync_runs. */
  private async onTimer(task: SyncTask, trigger: SyncTrigger): Promise<void> {
    const firedAt = Date.now();
    this.scheduler.deleteTimeout(this.timerName(task));
    this.nextRunAt[task] = null;
    try {
      if (task === 'live') {
        await this.runLive(trigger);
        return;
      }
      const req = await this.requestRun(task, trigger);
      if (req.started) {
        await req.done;
      } else {
        this.logger.warn(
          `Tarea ${task}: se omitió la corrida programada porque otra sigue en curso desde ${req.runningSince?.toISOString() ?? '?'}`,
        );
      }
    } catch (err) {
      this.logger.error(`Tarea ${task} falló: ${errorMessage(err)}`);
    } finally {
      this.schedule(task, this.nextDelay(task, firedAt), 'schedule');
    }
  }

  // ---------------------------------------------------------------------------
  // Ejecución

  private async execute(
    task: SyncTask,
    trigger: SyncTrigger,
    onRowCreated: (row: SyncRun) => void,
  ): Promise<SyncRun> {
    const row = await this.runs.save(
      this.runs.create({
        task,
        trigger,
        startedAt: new Date(),
        status: 'running',
      }),
    );
    onRowCreated(row);
    this.logger.log(`Tarea ${task} (${trigger}) iniciada, corrida ${row.id}`);

    let outcome: TaskOutcome;
    try {
      outcome =
        task === 'fixtures'
          ? await this.syncFixtures()
          : task === 'predictions'
            ? await this.syncPredictions()
            : task === 'odds'
              ? await this.syncOdds(row.id)
              : await this.syncEnrichment();
    } catch (err) {
      outcome = {
        ...emptyOutcome('error'),
        error: errorMessage(err),
      };
    }

    Object.assign(row, outcome, { finishedAt: new Date() });
    const secs = (
      (row.finishedAt!.getTime() - row.startedAt.getTime()) /
      1000
    ).toFixed(1);
    const msg = `Tarea ${task} corrida ${row.id}: ${row.status} en ${secs} s${row.error ? ` — ${row.error}` : ''}`;
    if (row.status === 'error') this.logger.error(msg);
    else if (row.status === 'success') this.logger.log(msg);
    else this.logger.warn(msg);

    try {
      return await this.runs.save(row);
    } catch (err) {
      this.logger.error(
        `No se pudo guardar el resultado de la corrida ${row.id}: ${errorMessage(err)}`,
      );
      return row;
    }
  }

  /**
   * Ingesta con force de la temporada actual de cada liga del catálogo y de las
   * copas europeas (EUROPEAN_CUPS). La temporada actual se toma de GET /leagues
   * (current: true), así el cambio de temporada se detecta solo. Esa respuesta
   * queda en caché y la reutiliza ingestFixtures: 2 solicitudes por competición,
   * más 1 por la tabla de posiciones de cada liga del catálogo si la guardada
   * tiene 3 h o más.
   */
  private syncFixtures(): Promise<TaskOutcome> {
    return this.writeMutex.runExclusive(() =>
      this.liveMutex.runExclusive(() => this.syncFixturesNow()),
    );
  }

  /**
   * Una consulta en vivo. Se registra en sync_runs solo si cambió algún partido,
   * si falló o si se pidió a mano; las demás quedan en liveLast (status).
   * Devuelve 'busy' si otra consulta sigue en curso, y null si no se registró
   * (o se omitió porque corre la sincronización de partidos).
   */
  private async runLive(
    trigger: SyncTrigger,
  ): Promise<SyncRun | null | 'busy'> {
    if (this.locks.fixtures.isRunning) {
      this.logger.debug('Live: se omite, corre la sincronización de partidos');
      return null;
    }
    const r = await this.locks.live.run(() =>
      this.liveMutex.runExclusive(async () => {
        const startedAt = new Date();
        let tick: LiveTickResult | null = null;
        let error: string | null = null;
        try {
          tick = await this.live.tick();
        } catch (err) {
          error = errorMessage(err);
          this.logger.error(`Live: ${error}`);
        }
        this.countLive(tick);
        const record =
          error !== null ||
          (tick?.changes.length ?? 0) > 0 ||
          (tick?.lineupsPublished ?? 0) > 0 ||
          trigger === 'manual';
        let row: SyncRun | null = null;
        if (record) {
          try {
            row = await this.runs.save(
              this.runs.create({
                ...emptyOutcome(
                  error ? 'error' : tick?.skippedReason ? 'skipped' : 'success',
                ),
                task: 'live',
                trigger,
                startedAt,
                finishedAt: new Date(),
                requestsSpent: tick?.requests ?? null,
                fixturesUpdated: tick?.changes.length ?? null,
                error: error ?? tick?.skippedReason ?? null,
                details: tick ? { ...tick } : null,
              }),
            );
          } catch (err) {
            this.logger.error(
              `Live: no se pudo guardar en sync_runs: ${errorMessage(err)}`,
            );
          }
        }
        if (tick) this.liveLast = { ...tick, recordedRunId: row?.id ?? null };
        return row;
      }),
    );
    return r.ran ? r.value : 'busy';
  }

  private countLive(tick: LiveTickResult | null) {
    const day = new Date().toISOString().slice(0, 10);
    if (this.liveToday.utcDay !== day) {
      this.liveToday = { utcDay: day, ticks: 0, polls: 0, requests: 0 };
    }
    this.liveToday.ticks++;
    if (tick?.polled) this.liveToday.polls++;
    this.liveToday.requests += tick?.requests ?? 0;
  }

  /**
   * Estadísticas, alineaciones y eventos; partidos de cada equipo en todas las
   * competiciones; historial entre equipos. Gasta solo lo que quede arriba de
   * SYNC_ENRICHMENT_RESERVE_REQUESTS y se reanuda en la siguiente corrida.
   */
  private syncEnrichment(): Promise<TaskOutcome> {
    return this.writeMutex.runExclusive(async () => {
      const r = await this.enrichment.run();
      // Con las estadísticas definitivas ya se pueden calificar córners, tiros y tarjetas.
      const marketJournal = await this.gradeMarkets();
      const other = {
        created:
          r.headToHead.fixtures.created + r.teamFixtures.fixtures.created,
        updated:
          r.headToHead.fixtures.updated + r.teamFixtures.fixtures.updated,
      };
      return {
        ...emptyOutcome(r.status),
        requestsSpent: r.requestsSpent,
        fixturesCreated: other.created,
        fixturesUpdated: other.updated,
        error: r.status === 'success' ? null : r.message,
        details: { ...r, marketJournal },
      };
    });
  }

  /** Califica la bitácora de mercados; un error no hace fallar la tarea. */
  private async gradeMarkets() {
    try {
      return await this.marketJournal.gradePending();
    } catch (err) {
      this.logger.error(
        `No se pudo calificar la bitácora de mercados: ${errorMessage(err)}`,
      );
      return { error: errorMessage(err) };
    }
  }

  private async syncFixturesNow(): Promise<TaskOutcome> {
    const remainingBefore = await this.apiFootball.getRemainingToday();
    const quota = checkQuota(remainingBefore, this.config.minRemainingRequests);
    if (!quota.allowed) {
      return {
        ...emptyOutcome('skipped'),
        error: quota.reason,
        details: { remainingBefore },
      };
    }

    const callsBefore = this.apiFootball.realRequestCount;
    const leagues: LeagueSyncResult[] = [];
    // Las copas europeas solo se guardan: sin tabla de posiciones ni pronósticos.
    for (const league of [...SUPPORTED_LEAGUE_IDS, ...EUROPEAN_CUP_IDS]) {
      const isCup = EUROPEAN_CUP_IDS.includes(league);
      let season: number | null = null;
      try {
        const { data } = await this.apiFootball.getLeague(league, {
          maxAgeHours: 24,
          force: true,
        });
        season = data.response[0]?.seasons.find((s) => s.current)?.year ?? null;
        if (season === null) {
          throw new Error(
            `API-Football no marca ninguna temporada actual de la liga ${league}`,
          );
        }
        const summary = await this.ingestion.ingestFixtures(
          league,
          season,
          true,
          false,
        );
        await this.markCurrentSeason(league, season);
        // Tabla de posiciones: a lo más una descarga cada 3 h por liga. Si falla,
        // la liga no cuenta como error; queda anotado en details.
        const standings = isCup
          ? undefined
          : await this.refreshStandings(league, season);
        leagues.push({
          league,
          season,
          status: 'ok',
          created: summary.fixtures.created,
          updated: summary.fixtures.updated,
          newResults: summary.fixtures.newResults,
          standings,
        });
      } catch (err) {
        const error = errorMessage(err);
        this.logger.error(`Sincronización de la liga ${league}: ${error}`);
        leagues.push({ league, season, status: 'error', error });
      }
    }

    let remainingAfter: number | null = null;
    try {
      remainingAfter = await this.apiFootball.getRemainingToday();
    } catch {
      // /status no es indispensable para cerrar la corrida.
    }

    const ok = leagues.filter((l) => l.status === 'ok');
    const failed = leagues.filter((l) => l.status === 'error');
    const sum = (k: 'created' | 'updated') =>
      ok.reduce((acc, l) => acc + (l[k] ?? 0), 0);
    return {
      ...emptyOutcome(
        !failed.length ? 'success' : ok.length ? 'partial' : 'error',
      ),
      requestsSpent: this.apiFootball.realRequestCount - callsBefore,
      fixturesCreated: sum('created'),
      fixturesUpdated: sum('updated'),
      error: failed.length
        ? failed.map((l) => `${l.league}: ${l.error}`).join(' | ')
        : null,
      details: { remainingBefore, remainingAfter, leagues },
    };
  }

  /** "downloaded", "fresh" o el error; un error no hace fallar la liga. */
  private async refreshStandings(
    league: number,
    season: number,
  ): Promise<string> {
    try {
      return (await this.standings.refreshIfStale(league, season))
        ? 'downloaded'
        : 'fresh';
    } catch (err) {
      const standings = `error: ${errorMessage(err)}`;
      this.logger.warn(`Tabla de posiciones ${league}: ${standings}`);
      return standings;
    }
  }

  /** Deja is_current solo en la temporada que API-Football marca como actual. */
  private async markCurrentSeason(league: number, year: number) {
    await this.dataSource.query(
      `UPDATE seasons s JOIN competitions c ON c.id = s.competition_id
       SET s.is_current = (s.year = ?)
       WHERE c.api_football_id = ?`,
      [year, league],
    );
  }

  /**
   * Pide predicciones de los partidos sin empezar de las próximas horas, para que
   * pre_match_predictions guarde una captura nueva de cada partido cuando cambie
   * antes del inicio (la última es la que se califica). Reutiliza las
   * vigentes (PredictionsService) y no gasta solicitudes de API-Football.
   */
  private async syncPredictions(): Promise<TaskOutcome> {
    const out = await this.predictUpcoming();
    // Califica los mercados de los partidos que ya terminaron (goles y primer
    // tiempo en cuanto hay marcador; estadísticas cuando las trae enrichment).
    const marketJournal = await this.gradeMarkets();
    return { ...out, details: { ...(out.details ?? {}), marketJournal } };
  }

  private async predictUpcoming(): Promise<TaskOutcome> {
    const now = new Date();
    const { windowHours } = this.config.predictions;
    const { from, to } = upcomingWindow(now, windowHours);
    const candidates = await this.fixtures
      .createQueryBuilder('f')
      .innerJoin('f.competition', 'c')
      .select([
        'f.id',
        'f.apiFootballId',
        'f.competitionId',
        'f.statusShort',
        'f.kickoffAt',
      ])
      .where('c.apiFootballId IN (:...leagues)', {
        leagues: [...SUPPORTED_LEAGUE_IDS],
      })
      .andWhere('f.statusShort IN (:...statuses)', {
        statuses: [...NOT_STARTED_STATUSES],
      })
      .andWhere('f.kickoffAt > :from AND f.kickoffAt <= :to', { from, to })
      .orderBy('f.kickoffAt', 'ASC')
      .getMany();
    const upcoming = selectUpcomingFixtures(candidates, now, windowHours);

    const base = { ...emptyOutcome('success'), predictionsSaved: 0 };
    if (!upcoming.length) {
      return { ...base, details: { windowHours, fixturesInWindow: 0 } };
    }

    const ids = upcoming.map((f) => f.id);
    // Filas = capturas: la diferencia son las capturas nuevas de esta corrida.
    const before = await this.preMatch.count({ where: { fixtureId: In(ids) } });
    const result = await this.predictions.getForFixtures(upcoming);
    const after = await this.preMatch.count({ where: { fixtureId: In(ids) } });
    const withPreMatch = await this.fixturesWithPreMatch(ids);
    const withMarkets = await this.marketJournal.fixturesWithCaptures(ids);

    if (!result.available) {
      return {
        ...base,
        status: 'error',
        predictionsSaved: after - before,
        error: `Servicio de modelos no disponible; se reintenta en la siguiente corrida. ${result.reason}`,
        details: { windowHours, fixturesInWindow: upcoming.length },
      };
    }

    const errorsByCode: Record<string, number> = {};
    for (const e of result.errors.values()) {
      errorsByCode[e.code] = (errorsByCode[e.code] ?? 0) + 1;
    }
    return {
      ...base,
      predictionsSaved: after - before,
      details: {
        windowHours,
        fixturesInWindow: upcoming.length,
        withPreMatchPrediction: withPreMatch,
        withMarketCaptures: withMarkets,
        withoutPrediction: result.errors.size,
        errorsByCode,
      },
    };
  }

  /**
   * Captura diaria de cuotas de The Odds API (1 crédito por liga). Las copas
   * europeas solo se piden si tienen partidos en las próximas
   * ODDS_CUP_WINDOW_HOURS. No corre si quedan menos de
   * SYNC_ODDS_MIN_REMAINING_CREDITS créditos.
   */
  private async syncOdds(runId: number): Promise<TaskOutcome> {
    const r = await this.odds.capture(
      this.config.odds.minRemainingCredits,
      runId,
    );
    const unmatchedTeams = r.leagues
      .filter((l) => l.unmatchedTeams.length)
      .map((l) => ({ league: l.league, teams: l.unmatchedTeams }));
    return {
      ...emptyOutcome(r.status),
      requestsSpent: r.creditsSpent,
      oddsSnapshotsSaved: r.saved,
      error: r.error,
      details: {
        capturedAt: r.capturedAt,
        creditsRemainingBefore: r.remainingBefore,
        creditsRemainingAfter: r.remainingAfter,
        minRemainingCredits: this.config.odds.minRemainingCredits,
        unmatchedTeams,
        leagues: r.leagues,
      },
    };
  }

  // ---------------------------------------------------------------------------
  // Estado

  private lastSuccessfulRun(task: SyncTask): Promise<SyncRun | null> {
    return this.runs.findOne({
      where: { task, status: In<SyncStatus>(['success', 'partial']) },
      order: { startedAt: 'DESC' },
    });
  }

  async getStatus() {
    const now = new Date();
    const tasks = {} as Record<SyncTask, unknown>;
    for (const task of SYNC_TASKS) {
      const [lastRun, lastSuccess] = await Promise.all([
        this.runs.findOne({ where: { task }, order: { startedAt: 'DESC' } }),
        this.lastSuccessfulRun(task),
      ]);
      const schedule =
        task === 'live'
          ? {
              intervalSeconds: this.config.live.intervalSeconds,
              leadMinutes: this.config.live.leadMinutes,
              lastTick: this.liveLast,
              today: this.liveToday,
            }
          : task === 'odds'
            ? {
                hour: this.config.odds.hour,
                timeZone: MEXICO_TZ,
                minRemainingCredits: this.config.odds.minRemainingCredits,
              }
            : {
                intervalMinutes: this.config[task].intervalMinutes,
                ...(task === 'enrichment'
                  ? { reserveRequests: this.config.enrichment.reserveRequests }
                  : {}),
                ...(task === 'predictions'
                  ? { windowHours: this.config.predictions.windowHours }
                  : {}),
              };
      tasks[task] = {
        enabled: this.config[task].enabled,
        ...schedule,
        running: this.locks[task].isRunning,
        runningSince: this.locks[task].runningSince,
        nextRunAt: this.nextRunAt[task],
        lastSuccessAt: lastSuccess?.startedAt ?? null,
        lastRun,
      };
    }

    return {
      now,
      tasks,
      apiFootball: await this.quotaToday(now),
      odds: await this.oddsStatus(),
      enrichment: await this.enrichment.plan().catch((err: unknown) => ({
        error: errorMessage(err),
      })),
      preMatchPredictions: await this.preMatchByLeague(now),
    };
  }

  /**
   * Créditos de The Odds API (GET /sports, no gasta), capturas por liga y los
   * equipos o eventos que no se pudieron emparejar en la última captura.
   */
  private async oddsStatus() {
    let credits: Record<string, unknown>;
    try {
      const q = await this.odds.getQuota();
      credits = {
        remaining: q.remaining,
        used: q.used,
        minRemainingForSync: this.config.odds.minRemainingCredits,
      };
    } catch (err) {
      credits = {
        error: errorMessage(err),
        minRemainingForSync: this.config.odds.minRemainingCredits,
      };
    }
    const lastCapture = await this.runs.findOne({
      where: { task: 'odds', status: In<SyncStatus>(['success', 'partial']) },
      order: { startedAt: 'DESC' },
    });
    const leagues = (lastCapture?.details?.leagues ?? []) as {
      league: number;
      unmatchedTeams: string[];
      unmatchedEvents: unknown[];
    }[];
    return {
      credits,
      byLeague: await this.odds.coverageByLeague(
        this.config.predictions.windowHours,
      ),
      unmatched: {
        runId: lastCapture?.id ?? null,
        capturedAt: lastCapture?.details?.capturedAt ?? null,
        teams: leagues
          .filter((l) => l.unmatchedTeams.length)
          .map((l) => ({ league: l.league, teams: l.unmatchedTeams })),
        events: leagues.flatMap((l) =>
          l.unmatchedEvents.map((e) => ({
            league: l.league,
            ...(e as object),
          })),
        ),
      },
    };
  }

  /** API-Football reinicia el conteo diario a las 00:00 UTC. */
  private async quotaToday(now: Date) {
    const utcMidnight = new Date(now.toISOString().slice(0, 10) + 'T00:00:00Z');
    const spent = await this.runs
      .createQueryBuilder('r')
      .select('COALESCE(SUM(r.requestsSpent), 0)', 'spent')
      .where('r.task IN (:...tasks)', {
        tasks: ['fixtures', 'enrichment', 'live'],
      })
      .andWhere('r.startedAt >= :d', { d: utcMidnight })
      .getRawOne<{ spent: string }>();
    const base = {
      minRemainingForSync: this.config.minRemainingRequests,
      spentBySyncToday: Number(spent?.spent ?? 0),
    };
    try {
      const { requests, subscription } = await this.apiFootball.getStatus();
      return {
        ...base,
        plan: subscription.plan,
        requestsToday: requests.current,
        dailyLimit: requests.limit_day,
        remaining: requests.limit_day - requests.current,
      };
    } catch (err) {
      return { ...base, error: errorMessage(err) };
    }
  }

  /** Cuántos de estos partidos tienen al menos una captura 1X2. */
  private async fixturesWithPreMatch(ids: number[]): Promise<number> {
    if (!ids.length) return 0;
    const [row] = await this.dataSource.query<{ n: number | string }[]>(
      `SELECT COUNT(DISTINCT fixture_id) AS n FROM pre_match_predictions WHERE fixture_id IN (?)`,
      [ids],
    );
    return Number(row?.n ?? 0);
  }

  /** Partidos con pronóstico previo por liga, y cobertura de la ventana actual. */
  private async preMatchByLeague(now: Date) {
    const { from, to } = upcomingWindow(
      now,
      this.config.predictions.windowHours,
    );
    const saved = await this.dataSource.query<
      { league: number; saved: string }[]
    >(
      `SELECT c.api_football_id AS league, COUNT(DISTINCT p.fixture_id) AS saved
       FROM pre_match_predictions p
       JOIN fixtures f ON f.id = p.fixture_id
       JOIN competitions c ON c.id = f.competition_id
       GROUP BY c.api_football_id`,
    );
    const upcoming = await this.dataSource.query<
      { league: number; total: string; covered: string }[]
    >(
      `SELECT c.api_football_id AS league, COUNT(DISTINCT f.id) AS total,
              COUNT(DISTINCT p.fixture_id) AS covered
       FROM fixtures f
       JOIN competitions c ON c.id = f.competition_id
       LEFT JOIN pre_match_predictions p ON p.fixture_id = f.id
       WHERE f.status_short IN (?) AND f.kickoff_at > ? AND f.kickoff_at <= ?
       GROUP BY c.api_football_id`,
      [[...NOT_STARTED_STATUSES], from, to],
    );
    const savedOf = new Map(
      saved.map((r) => [Number(r.league), Number(r.saved)]),
    );
    const upcomingOf = new Map(upcoming.map((r) => [Number(r.league), r]));
    const byLeague = SUPPORTED_LEAGUES.map((l) => {
      const u = upcomingOf.get(l.apiFootballId);
      return {
        league: l.apiFootballId,
        name: l.name,
        saved: savedOf.get(l.apiFootballId) ?? 0,
        upcomingInWindow: Number(u?.total ?? 0),
        upcomingWithPreMatch: Number(u?.covered ?? 0),
      };
    });
    return {
      total: byLeague.reduce((acc, l) => acc + l.saved, 0),
      byLeague,
    };
  }
}

function emptyOutcome(status: SyncStatus): TaskOutcome {
  return {
    status,
    requestsSpent: null,
    fixturesCreated: null,
    fixturesUpdated: null,
    predictionsSaved: null,
    oddsSnapshotsSaved: null,
    error: null,
    details: null,
  };
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}
