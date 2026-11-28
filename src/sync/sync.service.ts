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
import {
  SUPPORTED_LEAGUES,
  SUPPORTED_LEAGUE_IDS,
} from '../football/leagues.catalog';
import { IngestionService } from '../ingestion/ingestion.service';
import { PreMatchPrediction } from '../predictions/entities/pre-match-prediction.entity';
import { PredictionsService } from '../predictions/predictions.service';
import {
  SYNC_TASKS,
  SyncRun,
  SyncStatus,
  SyncTask,
  SyncTrigger,
} from './entities/sync-run.entity';
import {
  TaskLock,
  checkQuota,
  delayUntilNextRun,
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
  error?: string;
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
  };
  private readonly nextRunAt: Record<SyncTask, Date | null> = {
    fixtures: null,
    predictions: null,
  };
  private shuttingDown = false;

  constructor(
    config: ConfigService,
    private readonly scheduler: SchedulerRegistry,
    private readonly ingestion: IngestionService,
    private readonly apiFootball: ApiFootballService,
    private readonly predictions: PredictionsService,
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

  intervalMs(task: SyncTask): number {
    return this.config[task].intervalMinutes * MINUTE_MS;
  }

  /**
   * Lanza una tarea fuera de su horario. No mueve la siguiente corrida programada.
   * Si la tarea ya está corriendo, no hace nada y regresa started: false.
   */
  async requestRun(
    task: SyncTask,
    trigger: SyncTrigger,
  ): Promise<RunRequestResult> {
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
      const delay = delayUntilNextRun(
        last?.startedAt ?? null,
        this.intervalMs(task),
        new Date(),
      );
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
    if (delayMs > 0) {
      this.logger.log(`Tarea ${task}: siguiente corrida ${at.toISOString()}`);
    }
  }

  /** Nunca lanza: cualquier error queda en el log y en sync_runs. */
  private async onTimer(task: SyncTask, trigger: SyncTrigger): Promise<void> {
    const firedAt = Date.now();
    this.scheduler.deleteTimeout(this.timerName(task));
    this.nextRunAt[task] = null;
    try {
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
      const next = firedAt + this.intervalMs(task) - Date.now();
      this.schedule(task, Math.max(0, next), 'schedule');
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
          : await this.syncPredictions();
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
   * Ingesta con force de la temporada actual de cada liga del catálogo. La
   * temporada actual se toma de GET /leagues (current: true), así el cambio de
   * temporada se detecta solo. Esa respuesta queda en caché y la reutiliza
   * ingestFixtures: 2 solicitudes por liga.
   */
  private async syncFixtures(): Promise<TaskOutcome> {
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
    for (const league of SUPPORTED_LEAGUE_IDS) {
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
        leagues.push({
          league,
          season,
          status: 'ok',
          created: summary.fixtures.created,
          updated: summary.fixtures.updated,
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
      status: !failed.length ? 'success' : ok.length ? 'partial' : 'error',
      requestsSpent: this.apiFootball.realRequestCount - callsBefore,
      fixturesCreated: sum('created'),
      fixturesUpdated: sum('updated'),
      predictionsSaved: null,
      error: failed.length
        ? failed.map((l) => `${l.league}: ${l.error}`).join(' | ')
        : null,
      details: { remainingBefore, remainingAfter, leagues },
    };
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
   * la primera quede en pre_match_predictions antes del inicio. Reutiliza las
   * vigentes (PredictionsService) y no gasta solicitudes de API-Football.
   */
  private async syncPredictions(): Promise<TaskOutcome> {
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
    const before = await this.preMatch.count({ where: { fixtureId: In(ids) } });
    const result = await this.predictions.getForFixtures(upcoming);
    const after = await this.preMatch.count({ where: { fixtureId: In(ids) } });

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
        withPreMatchPrediction: after,
        withoutPrediction: result.errors.size,
        errorsByCode,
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
      tasks[task] = {
        enabled: this.config[task].enabled,
        intervalMinutes: this.config[task].intervalMinutes,
        ...(task === 'predictions'
          ? { windowHours: this.config.predictions.windowHours }
          : {}),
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
      preMatchPredictions: await this.preMatchByLeague(now),
    };
  }

  /** API-Football reinicia el conteo diario a las 00:00 UTC. */
  private async quotaToday(now: Date) {
    const utcMidnight = new Date(now.toISOString().slice(0, 10) + 'T00:00:00Z');
    const spent = await this.runs
      .createQueryBuilder('r')
      .select('COALESCE(SUM(r.requestsSpent), 0)', 'spent')
      .where('r.startedAt >= :d', { d: utcMidnight })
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

  /** Predicciones previas guardadas por liga, y cobertura de la ventana actual. */
  private async preMatchByLeague(now: Date) {
    const { from, to } = upcomingWindow(
      now,
      this.config.predictions.windowHours,
    );
    const saved = await this.dataSource.query<
      { league: number; saved: string }[]
    >(
      `SELECT c.api_football_id AS league, COUNT(*) AS saved
       FROM pre_match_predictions p
       JOIN fixtures f ON f.id = p.fixture_id
       JOIN competitions c ON c.id = f.competition_id
       GROUP BY c.api_football_id`,
    );
    const upcoming = await this.dataSource.query<
      { league: number; total: string; covered: string }[]
    >(
      `SELECT c.api_football_id AS league, COUNT(*) AS total, COUNT(p.id) AS covered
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
    error: null,
    details: null,
  };
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}
