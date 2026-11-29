import {
  Column,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';
import { Fixture } from '../../football/entities/fixture.entity';
import type { ModelPrediction } from '../model-service.types';

/**
 * Predicción del servicio de modelos para un partido. Una por partido y versión de
 * parámetros: si ya existe, se reutiliza en vez de volver a pedirla.
 */
@Entity('predictions')
@Unique('uq_predictions_fixture_model', ['fixtureId', 'modelVersion'])
export class Prediction {
  @PrimaryGeneratedColumn({ unsigned: true })
  id: number;

  @Column({ name: 'fixture_id', unsigned: true })
  fixtureId: number;

  @ManyToOne(() => Fixture, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'fixture_id' })
  fixture: Fixture;

  /** Por ejemplo "elo-k15-ha20-reg0.25_dc-xi0.002-l2_10_t2023". */
  @Column({ name: 'model_version', length: 100 })
  modelVersion: string;

  /** El elemento de "predictions" que devolvió POST /predictions, completo. */
  @Column({ type: 'json' })
  response: ModelPrediction;

  @Column({ name: 'computed_at', type: 'datetime', precision: 6 })
  computedAt: Date;

  /**
   * response_schema_version del servicio al pedirla (viene en el sobre de
   * POST /predictions, no en cada predicción). null = guardada antes de existir
   * este campo: cuenta como versión 1, sin los mercados de Dixon-Coles.
   */
  @Column({
    name: 'response_schema_version',
    type: 'smallint',
    unsigned: true,
    nullable: true,
  })
  responseSchemaVersion: number | null;
}
