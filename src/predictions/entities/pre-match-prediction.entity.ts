import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';
import { Fixture } from '../../football/entities/fixture.entity';
import { OddsSnapshot } from '../../odds/entities/odds-snapshot.entity';
import type { ModelPrediction } from '../model-service.types';

/**
 * Bitácora de pronósticos 1X2: capturas de la predicción de un partido hechas
 * antes de que empezara (pre-match-captures.ts).
 *
 * - Se agrega una captura cuando cambian las probabilidades 1X2 o el
 *   model_version respecto a la última; nunca se modifica ni se borra una.
 * - Cuenta la última captura antes del inicio. Hasta el 2026-12-18 se guardaba
 *   solo la primera, así que esos partidos tienen una sola captura.
 */
@Entity('pre_match_predictions')
@Unique('uq_pre_match_predictions_capture', ['fixtureId', 'computedAt'])
export class PreMatchPrediction {
  @PrimaryGeneratedColumn({ unsigned: true })
  id: number;

  @Column({ name: 'fixture_id', unsigned: true })
  fixtureId: number;

  @ManyToOne(() => Fixture, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'fixture_id' })
  fixture: Fixture;

  @Column({ name: 'model_version', length: 100 })
  modelVersion: string;

  /** El elemento de "predictions" que devolvió POST /predictions, completo. */
  @Column({ type: 'json' })
  response: ModelPrediction;

  /** Cuándo se pidió la predicción: la fecha de la captura. */
  @Column({ name: 'computed_at', type: 'datetime', precision: 6 })
  computedAt: Date;

  /** Hora de inicio que tenía el partido en ese momento (puede cambiar después). */
  @Column({ name: 'kickoff_at', type: 'datetime' })
  kickoffAt: Date;

  /**
   * Última captura de cuotas (odds_snapshots) que existía al guardar la
   * predicción. null si no había ninguna (p. ej. temporadas pasadas).
   */
  @Column({
    name: 'odds_snapshot_id',
    type: 'int',
    unsigned: true,
    nullable: true,
  })
  oddsSnapshotId: number | null;

  @ManyToOne(() => OddsSnapshot, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'odds_snapshot_id' })
  oddsSnapshot: OddsSnapshot | null;

  @CreateDateColumn({ name: 'created_at', type: 'datetime' })
  createdAt: Date;
}
