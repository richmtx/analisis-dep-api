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
 *
 * En las copas europeas, un evento que no se pudo emparejar se guarda sin
 * partido (fixtureId null) y con el motivo en linkWarning; se liga solo si una
 * captura posterior del mismo evento sí empareja.
 */
@Entity('odds_snapshots')
@Index('idx_odds_snapshots_fixture_captured', ['fixtureId', 'capturedAt'])
@Index('idx_odds_snapshots_event_captured', ['oddsEventId', 'capturedAt'])
export class OddsSnapshot {
  @PrimaryGeneratedColumn({ unsigned: true })
  id: number;

  /** null: evento de una copa europea que no se pudo emparejar (ver linkWarning). */
  @Column({ name: 'fixture_id', type: 'int', unsigned: true, nullable: true })
  fixtureId: number | null;

  @ManyToOne(() => Fixture, { onDelete: 'CASCADE', nullable: true })
  @JoinColumn({ name: 'fixture_id' })
  fixture: Fixture | null;

  /** Id del evento en The Odds API. */
  @Column({ name: 'odds_event_id', length: 64 })
  oddsEventId: string;

  /** Competición en The Odds API (null en capturas anteriores a 2026-12-12). */
  @Column({ name: 'sport_key', type: 'varchar', length: 64, nullable: true })
  sportKey: string | null;

  /** Local y visitante como los nombra The Odds API. */
  @Column({
    name: 'odds_home_team',
    type: 'varchar',
    length: 100,
    nullable: true,
  })
  oddsHomeTeam: string | null;

  @Column({
    name: 'odds_away_team',
    type: 'varchar',
    length: 100,
    nullable: true,
  })
  oddsAwayTeam: string | null;

  /** Hora de inicio según The Odds API. */
  @Column({ name: 'commence_time', type: 'datetime', nullable: true })
  commenceTime: Date | null;

  /** Por qué no se ligó a un partido; null si está ligado. */
  @Column({
    name: 'link_warning',
    type: 'varchar',
    length: 255,
    nullable: true,
  })
  linkWarning: string | null;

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
