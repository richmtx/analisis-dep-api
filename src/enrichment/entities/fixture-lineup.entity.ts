import {
  Column,
  Entity,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';
import { Fixture } from '../../football/entities/fixture.entity';
import { Team } from '../../football/entities/team.entity';

/** Alineación de un equipo en un partido: formación y técnico. */
@Entity('fixture_lineups')
@Unique('uq_fixture_lineups', ['fixtureId', 'teamId'])
export class FixtureLineup {
  @PrimaryGeneratedColumn({ unsigned: true })
  id: number;

  @Column({ name: 'fixture_id', unsigned: true })
  fixtureId: number;

  @ManyToOne(() => Fixture, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'fixture_id' })
  fixture: Fixture;

  @Column({ name: 'team_id', unsigned: true })
  teamId: number;

  @ManyToOne(() => Team, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'team_id' })
  team: Team;

  /** "4-2-3-1" */
  @Column({ type: 'varchar', length: 20, nullable: true })
  formation: string | null;

  @Column({ name: 'coach_api_id', type: 'int', unsigned: true, nullable: true })
  coachApiId: number | null;

  @Column({ name: 'coach_name', type: 'varchar', length: 120, nullable: true })
  coachName: string | null;

  @OneToMany(() => FixtureLineupPlayer, (p) => p.lineup)
  players: FixtureLineupPlayer[];
}

/** Jugador de una alineación: titular o suplente. */
@Entity('fixture_lineup_players')
export class FixtureLineupPlayer {
  @PrimaryGeneratedColumn({ unsigned: true })
  id: number;

  @Column({ name: 'lineup_id', unsigned: true })
  lineupId: number;

  @ManyToOne(() => FixtureLineup, (l) => l.players, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'lineup_id' })
  lineup: FixtureLineup;

  @Column({
    name: 'player_api_id',
    type: 'int',
    unsigned: true,
    nullable: true,
  })
  playerApiId: number | null;

  @Column({ name: 'player_name', type: 'varchar', length: 120, nullable: true })
  playerName: string | null;

  @Column({ type: 'smallint', unsigned: true, nullable: true })
  number: number | null;

  /** G, D, M, F */
  @Column({ type: 'varchar', length: 5, nullable: true })
  position: string | null;

  /** "fila:columna"; null en suplentes. */
  @Column({ type: 'varchar', length: 10, nullable: true })
  grid: string | null;

  @Column({ name: 'is_starter' })
  isStarter: boolean;

  /** Orden en que vino en startXI / substitutes. */
  @Column({ name: 'sort_order', type: 'smallint', unsigned: true })
  sortOrder: number;
}
