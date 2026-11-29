import {
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { Fixture } from '../../football/entities/fixture.entity';
import { Team } from '../../football/entities/team.entity';

/**
 * Evento de un partido (gol, tarjeta, cambio, VAR), tal como lo da la API.
 *
 * En los cambios (type "subst") API-Football pone en `player` a quien SALE y en
 * `assist` a quien ENTRA. player_* y assist_* se guardan como vienen; sub_out_* y
 * sub_in_* lo dejan explícito y solo se llenan en los cambios.
 */
@Entity('fixture_events')
@Index('idx_fixture_events_fixture', ['fixtureId', 'sortOrder'])
export class FixtureEvent {
  @PrimaryGeneratedColumn({ unsigned: true })
  id: number;

  @Column({ name: 'fixture_id', unsigned: true })
  fixtureId: number;

  @ManyToOne(() => Fixture, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'fixture_id' })
  fixture: Fixture;

  /** Orden en que vino en la respuesta. */
  @Column({ name: 'sort_order', type: 'smallint', unsigned: true })
  sortOrder: number;

  @Column({ name: 'team_id', type: 'int', unsigned: true, nullable: true })
  teamId: number | null;

  @ManyToOne(() => Team, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'team_id' })
  team: Team | null;

  /** Minuto. Con signo: la API trae p. ej. -5 en tarjetas mostradas antes del inicio. */
  @Column({ type: 'smallint', nullable: true })
  elapsed: number | null;

  @Column({ type: 'smallint', nullable: true })
  extra: number | null;

  /** "Goal", "Card", "subst", "Var". */
  @Column({ length: 20 })
  type: string;

  @Column({ type: 'varchar', length: 80, nullable: true })
  detail: string | null;

  @Column({
    name: 'player_api_id',
    type: 'int',
    unsigned: true,
    nullable: true,
  })
  playerApiId: number | null;

  @Column({ name: 'player_name', type: 'varchar', length: 120, nullable: true })
  playerName: string | null;

  @Column({
    name: 'assist_api_id',
    type: 'int',
    unsigned: true,
    nullable: true,
  })
  assistApiId: number | null;

  @Column({ name: 'assist_name', type: 'varchar', length: 120, nullable: true })
  assistName: string | null;

  /** Solo en cambios: quien sale (= player). */
  @Column({
    name: 'sub_out_api_id',
    type: 'int',
    unsigned: true,
    nullable: true,
  })
  subOutApiId: number | null;

  @Column({
    name: 'sub_out_name',
    type: 'varchar',
    length: 120,
    nullable: true,
  })
  subOutName: string | null;

  /** Solo en cambios: quien entra (= assist). */
  @Column({
    name: 'sub_in_api_id',
    type: 'int',
    unsigned: true,
    nullable: true,
  })
  subInApiId: number | null;

  @Column({ name: 'sub_in_name', type: 'varchar', length: 120, nullable: true })
  subInName: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  comments: string | null;
}
