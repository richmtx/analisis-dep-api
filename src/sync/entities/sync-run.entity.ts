import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

export const SYNC_TASKS = [
  'fixtures',
  'predictions',
  'odds',
  'enrichment',
  'live',
] as const;
export type SyncTask = (typeof SYNC_TASKS)[number];

/** schedule = temporizador; startup = puesta al día al arrancar; manual = POST /api/sync/run. */
export type SyncTrigger = 'schedule' | 'startup' | 'manual';

/**
 * running: en curso. success: terminó sin errores. partial: alguna liga falló.
 * error: falló todo (o el servicio de modelos no respondió). skipped: no corrió
 * (cuota o créditos insuficientes).
 */
export type SyncStatus =
  'running' | 'success' | 'partial' | 'error' | 'skipped';

/** Una corrida de una tarea automática o manual. */
@Entity('sync_runs')
@Index('idx_sync_runs_task_started', ['task', 'startedAt'])
export class SyncRun {
  @PrimaryGeneratedColumn({ unsigned: true })
  id: number;

  @Column({ length: 20 })
  task: SyncTask;

  @Column({ name: 'trigger_type', length: 20 })
  trigger: SyncTrigger;

  @Column({ name: 'started_at', type: 'datetime', precision: 3 })
  startedAt: Date;

  @Column({
    name: 'finished_at',
    type: 'datetime',
    precision: 3,
    nullable: true,
  })
  finishedAt: Date | null;

  @Column({ length: 20 })
  status: SyncStatus;

  /** fixtures, enrichment y live: solicitudes a API-Football. odds: créditos de The Odds API. */
  @Column({
    name: 'requests_spent',
    type: 'int',
    unsigned: true,
    nullable: true,
  })
  requestsSpent: number | null;

  @Column({
    name: 'fixtures_created',
    type: 'int',
    unsigned: true,
    nullable: true,
  })
  fixturesCreated: number | null;

  @Column({
    name: 'fixtures_updated',
    type: 'int',
    unsigned: true,
    nullable: true,
  })
  fixturesUpdated: number | null;

  /** Filas nuevas en pre_match_predictions (solo predictions). */
  @Column({
    name: 'predictions_saved',
    type: 'int',
    unsigned: true,
    nullable: true,
  })
  predictionsSaved: number | null;

  /** Filas nuevas en odds_snapshots (solo odds). */
  @Column({
    name: 'odds_snapshots_saved',
    type: 'int',
    unsigned: true,
    nullable: true,
  })
  oddsSnapshotsSaved: number | null;

  @Column({ type: 'text', nullable: true })
  error: string | null;

  /** Desglose por liga, cuota consultada, partidos sin predicción, etc. */
  @Column({ type: 'json', nullable: true })
  details: Record<string, unknown> | null;
}
