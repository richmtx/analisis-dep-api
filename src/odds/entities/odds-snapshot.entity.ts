import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { Fixture } from '../../football/entities/fixture.entity';

/**
 * Captura de cuotas h2h de The Odds API para un partido. Nunca se sobrescribe:
 * cada captura es una fila nueva.
 */
@Entity('odds_snapshots')
@Index('idx_odds_snapshots_fixture_captured', ['fixtureId', 'capturedAt'])
export class OddsSnapshot {
  @PrimaryGeneratedColumn({ unsigned: true })
  id: number;

  @Column({ name: 'fixture_id', unsigned: true })
  fixtureId: number;

  @ManyToOne(() => Fixture, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'fixture_id' })
  fixture: Fixture;

  /** Id del evento en The Odds API. */
  @Column({ name: 'odds_event_id', length: 64 })
  oddsEventId: string;

  /** "pinnacle" o "average" (promedio de las casas de `bookmakers`). */
  @Column({ length: 40 })
  bookmaker: string;

  /** Claves de las casas usadas. */
  @Column({ type: 'json' })
  bookmakers: string[];

  @Column({ name: 'home_odds', type: 'double' })
  homeOdds: number;

  @Column({ name: 'draw_odds', type: 'double' })
  drawOdds: number;

  @Column({ name: 'away_odds', type: 'double' })
  awayOdds: number;

  /** Probabilidades sin margen (normalización proporcional). */
  @Column({ name: 'home_prob', type: 'double' })
  homeProb: number;

  @Column({ name: 'draw_prob', type: 'double' })
  drawProb: number;

  @Column({ name: 'away_prob', type: 'double' })
  awayProb: number;

  /** Suma de probabilidades implícitas − 1. */
  @Column({ type: 'double' })
  margin: number;

  /** Cuándo se pidió a The Odds API. */
  @Column({ name: 'captured_at', type: 'datetime', precision: 3 })
  capturedAt: Date;

  /** last_update que reportó la casa (en "average", el más reciente). */
  @Column({ name: 'bookmaker_updated_at', type: 'datetime', nullable: true })
  bookmakerUpdatedAt: Date | null;

  @Column({ name: 'sync_run_id', type: 'int', unsigned: true, nullable: true })
  syncRunId: number | null;

  @CreateDateColumn({ name: 'created_at', type: 'datetime' })
  createdAt: Date;
}
