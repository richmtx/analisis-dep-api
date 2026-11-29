import {
  Column,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';
import { Team } from '../../football/entities/team.entity';

/**
 * Cuándo se pidieron por última vez los partidos de un equipo en una temporada
 * (GET /fixtures?team=&season=). Permite reanudar y no repetir.
 */
@Entity('team_season_fetches')
@Unique('uq_team_season_fetches', ['teamId', 'season'])
export class TeamSeasonFetch {
  @PrimaryGeneratedColumn({ unsigned: true })
  id: number;

  @Column({ name: 'team_id', unsigned: true })
  teamId: number;

  @ManyToOne(() => Team, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'team_id' })
  team: Team;

  @Column({ type: 'smallint', unsigned: true })
  season: number;

  @Column({ name: 'fetched_at', type: 'datetime', precision: 3 })
  fetchedAt: Date;

  /** Partidos que devolvió la API (antes de quitar amistosos). */
  @Column({ type: 'smallint', unsigned: true })
  fixtures: number;
}

/**
 * Caché del historial entre dos equipos (GET /fixtures/headtohead). El par se
 * guarda ordenado (team_a_id < team_b_id). Los partidos van a la tabla fixtures.
 */
@Entity('head_to_head_fetches')
@Unique('uq_head_to_head_fetches', ['teamAId', 'teamBId'])
export class HeadToHeadFetch {
  @PrimaryGeneratedColumn({ unsigned: true })
  id: number;

  @Column({ name: 'team_a_id', unsigned: true })
  teamAId: number;

  @ManyToOne(() => Team, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'team_a_id' })
  teamA: Team;

  @Column({ name: 'team_b_id', unsigned: true })
  teamBId: number;

  @ManyToOne(() => Team, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'team_b_id' })
  teamB: Team;

  @Column({ name: 'fetched_at', type: 'datetime', precision: 3 })
  fetchedAt: Date;

  @Column({ type: 'smallint', unsigned: true })
  fixtures: number;
}
