import {
  Column,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';
import { Fixture } from '../../football/entities/fixture.entity';
import { Team } from '../../football/entities/team.entity';

const count = (name: string) =>
  Column({ name, type: 'smallint', unsigned: true, nullable: true });

const decimal = (name: string) =>
  Column({
    name,
    type: 'decimal',
    precision: 6,
    scale: 2,
    nullable: true,
    // mysql2 devuelve DECIMAL como texto.
    transformer: {
      to: (v: number | null) => v,
      from: (v: string | null) => (v === null ? null : Number(v)),
    },
  });

/**
 * Estadísticas de un equipo en un partido (GET /fixtures?ids=). En los conteos,
 * un null de la API se guarda como 0; si la API no trae ese dato, queda null.
 */
@Entity('fixture_team_stats')
@Unique('uq_fixture_team_stats', ['fixtureId', 'teamId'])
export class FixtureTeamStats {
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

  @Column({ name: 'is_home' })
  isHome: boolean;

  @count('shots_total') shotsTotal: number | null;
  @count('shots_on_goal') shotsOnGoal: number | null;
  @count('shots_off_goal') shotsOffGoal: number | null;
  @count('shots_blocked') shotsBlocked: number | null;
  @count('shots_inside_box') shotsInsideBox: number | null;
  @count('shots_outside_box') shotsOutsideBox: number | null;
  /** Porcentaje 0-100 ("37%" → 37). */
  @decimal('possession') possession: number | null;
  @count('corners') corners: number | null;
  @count('fouls') fouls: number | null;
  @count('offsides') offsides: number | null;
  @count('yellow_cards') yellowCards: number | null;
  @count('red_cards') redCards: number | null;
  @count('saves') saves: number | null;
  @count('passes_total') passesTotal: number | null;
  @count('passes_accurate') passesAccurate: number | null;
  /** Porcentaje 0-100. */
  @decimal('passes_pct') passesPct: number | null;
  /** Goles esperados; solo en partidos recientes. */
  @decimal('expected_goals') expectedGoals: number | null;
  @decimal('goals_prevented') goalsPrevented: number | null;
}
