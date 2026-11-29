import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { Competition } from './competition.entity';
import { Season } from './season.entity';
import { Team } from './team.entity';
import { Venue } from './venue.entity';

/**
 * Partido. Los goles y marcadores se guardan tal cual; el resultado se deduce de ellos.
 * No se guarda teams.*.winner: en partidos PEN indica quién ganó la tanda de penales,
 * no el resultado del partido.
 */
@Entity('fixtures')
@Index('idx_fixtures_season_kickoff', ['seasonId', 'kickoffAt'])
export class Fixture {
  @PrimaryGeneratedColumn({ unsigned: true })
  id: number;

  @Column({ name: 'api_football_id', unsigned: true, unique: true })
  apiFootballId: number;

  @Column({ name: 'competition_id', unsigned: true })
  competitionId: number;

  @ManyToOne(() => Competition, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'competition_id' })
  competition: Competition;

  @Column({ name: 'season_id', unsigned: true })
  seasonId: number;

  @ManyToOne(() => Season, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'season_id' })
  season: Season;

  /** Tal como viene en league.round, por ejemplo "Apertura - 1" o "Clausura - Final". */
  @Column({ length: 100 })
  round: string;

  /** Fecha y hora de inicio en UTC. */
  @Column({ name: 'kickoff_at', type: 'datetime' })
  kickoffAt: Date;

  /** Estado corto: NS, FT, AET, PEN, PST… */
  @Column({ name: 'status_short', length: 10 })
  statusShort: string;

  @Column({ name: 'home_team_id', unsigned: true })
  homeTeamId: number;

  @ManyToOne(() => Team, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'home_team_id' })
  homeTeam: Team;

  @Column({ name: 'away_team_id', unsigned: true })
  awayTeamId: number;

  @ManyToOne(() => Team, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'away_team_id' })
  awayTeam: Team;

  @Column({ name: 'venue_id', type: 'int', unsigned: true, nullable: true })
  venueId: number | null;

  @ManyToOne(() => Venue, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'venue_id' })
  venue: Venue | null;

  @Column({ type: 'varchar', length: 100, nullable: true })
  referee: string | null;

  @Column({
    name: 'home_goals',
    type: 'tinyint',
    unsigned: true,
    nullable: true,
  })
  homeGoals: number | null;

  @Column({
    name: 'away_goals',
    type: 'tinyint',
    unsigned: true,
    nullable: true,
  })
  awayGoals: number | null;

  @Column({
    name: 'halftime_home',
    type: 'tinyint',
    unsigned: true,
    nullable: true,
  })
  halftimeHome: number | null;

  @Column({
    name: 'halftime_away',
    type: 'tinyint',
    unsigned: true,
    nullable: true,
  })
  halftimeAway: number | null;

  @Column({
    name: 'fulltime_home',
    type: 'tinyint',
    unsigned: true,
    nullable: true,
  })
  fulltimeHome: number | null;

  @Column({
    name: 'fulltime_away',
    type: 'tinyint',
    unsigned: true,
    nullable: true,
  })
  fulltimeAway: number | null;

  @Column({
    name: 'extratime_home',
    type: 'tinyint',
    unsigned: true,
    nullable: true,
  })
  extratimeHome: number | null;

  @Column({
    name: 'extratime_away',
    type: 'tinyint',
    unsigned: true,
    nullable: true,
  })
  extratimeAway: number | null;

  @Column({
    name: 'penalty_home',
    type: 'tinyint',
    unsigned: true,
    nullable: true,
  })
  penaltyHome: number | null;

  @Column({
    name: 'penalty_away',
    type: 'tinyint',
    unsigned: true,
    nullable: true,
  })
  penaltyAway: number | null;

  @CreateDateColumn({ name: 'created_at', type: 'datetime' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'datetime' })
  updatedAt: Date;

  /**
   * Cuándo se pidieron estadísticas, alineaciones y eventos (GET /fixtures?ids=).
   * null si nunca.
   */
  @Column({ name: 'details_fetched_at', type: 'datetime', nullable: true })
  detailsFetchedAt: Date | null;

  /** Minuto del partido según la API (status.elapsed). null antes del inicio. */
  @Column({ type: 'smallint', nullable: true })
  elapsed: number | null;

  /** Minutos de compensación (status.extra). */
  @Column({ name: 'elapsed_extra', type: 'smallint', nullable: true })
  elapsedExtra: number | null;

  /** Última vez que la tarea live actualizó este partido. */
  @Column({
    name: 'live_updated_at',
    type: 'datetime',
    precision: 3,
    nullable: true,
  })
  liveUpdatedAt: Date | null;

  /**
   * Última vez que la tarea live guardó estadísticas, alineaciones y eventos
   * parciales (antes o durante el partido). No sustituye a details_fetched_at,
   * que solo marca la versión definitiva de la descarga de datos extra.
   */
  @Column({
    name: 'live_details_at',
    type: 'datetime',
    precision: 3,
    nullable: true,
  })
  liveDetailsAt: Date | null;
}
