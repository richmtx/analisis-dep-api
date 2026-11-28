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
 * Bitácora de pronósticos: la primera predicción que se pidió de un partido antes
 * de que empezara. Una por partido; se inserta con INSERT IGNORE y nunca se
 * sobrescribe, aunque después cambien el modelo o los resultados.
 */
@Entity('pre_match_predictions')
@Unique('uq_pre_match_predictions_fixture', ['fixtureId'])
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

  /** Cuándo se pidió la predicción. */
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
