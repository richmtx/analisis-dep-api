import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';
import { Fixture } from '../../football/entities/fixture.entity';

/**
 * Bitácora de mercados: una fila por partido, mercado, línea, lado y captura.
 *
 * - Solo se insertan capturas hechas antes del inicio, y nunca se modifican sus
 *   probabilidades (INSERT IGNORE). Si el modelo cambia antes del inicio, se
 *   agrega otra captura del grupo (partido, mercado, línea).
 * - Al calificar cuenta solo la última captura de cada grupo antes del inicio
 *   (counted = 1); las anteriores quedan con counted = 0.
 * - La calificación (hit, log_loss, brier) se llena cuando hay datos para
 *   hacerlo; mientras falten (p. ej. estadísticas), queda en null.
 * - El 1X2 sigue en pre_match_predictions, sin cambios.
 */
@Entity('pre_match_market_predictions')
@Unique('uq_pmmp_capture', [
  'fixtureId',
  'market',
  'line',
  'side',
  'capturedAt',
])
@Index('idx_pmmp_grading', ['counted', 'gradedAt'])
@Index('idx_pmmp_market', ['market', 'line'])
export class PreMatchMarketPrediction {
  @PrimaryGeneratedColumn({ unsigned: true })
  id: number;

  @Column({ name: 'fixture_id', unsigned: true })
  fixtureId: number;

  @ManyToOne(() => Fixture, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'fixture_id' })
  fixture: Fixture;

  /** goals_total, corners_home… (markets/market-catalog.ts) */
  @Column({ length: 40 })
  market: string;

  /** '2.5'; '' si el mercado no tiene línea. */
  @Column({ length: 10, default: '' })
  line: string;

  /** over, under, yes, no, home, draw, away, home_or_draw…, o un marcador ("2-1"). */
  @Column({ length: 20 })
  side: string;

  @Column({ type: 'double' })
  probability: number;

  /** Valor esperado (goles, córners, tiros a puerta, tarjetas); null si no aplica. */
  @Column({ type: 'double', nullable: true })
  expected: number | null;

  @Column({ name: 'model_version', length: 100 })
  modelVersion: string;

  /** El lado más probable de su grupo (uno por grupo). */
  @Column({ name: 'is_favorite', type: 'boolean' })
  isFavorite: boolean;

  /** Cuándo calculó el modelo esta predicción (predictions.computed_at); siempre antes del inicio. */
  @Column({ name: 'captured_at', type: 'datetime', precision: 6 })
  capturedAt: Date;

  /** Hora de inicio que tenía el partido al capturar. */
  @Column({ name: 'kickoff_at', type: 'datetime' })
  kickoffAt: Date;

  /** null: aún no se decide; 1: última captura antes del inicio; 0: reemplazada por otra posterior. */
  @Column({ type: 'boolean', nullable: true })
  counted: boolean | null;

  /** Resultado real del grupo para mostrar ("5", "2-1", "home"). */
  @Column({ type: 'varchar', length: 20, nullable: true })
  actual: string | null;

  /** ¿Se cumplió este lado? */
  @Column({ type: 'boolean', nullable: true })
  hit: boolean | null;

  @Column({ name: 'log_loss', type: 'double', nullable: true })
  logLoss: number | null;

  @Column({ type: 'double', nullable: true })
  brier: number | null;

  @Column({
    name: 'graded_at',
    type: 'datetime',
    precision: 6,
    nullable: true,
  })
  gradedAt: Date | null;

  @CreateDateColumn({ name: 'created_at', type: 'datetime' })
  createdAt: Date;
}
