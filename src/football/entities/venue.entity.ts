import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

/**
 * Estadio. API-Football a veces manda el estadio sin id (pasa con Estadio Universitario,
 * Olímpico Universitario y León), por eso api_football_id es nullable: esos se
 * identifican por nombre + ciudad. MySQL permite varios NULL en un índice único.
 */
@Entity('venues')
@Index('idx_venues_name_city', ['name', 'city'])
export class Venue {
  @PrimaryGeneratedColumn({ unsigned: true })
  id: number;

  @Column({
    name: 'api_football_id',
    type: 'int',
    unsigned: true,
    unique: true,
    nullable: true,
  })
  apiFootballId: number | null;

  @Column({ length: 150 })
  name: string;

  @Column({ type: 'varchar', length: 100, nullable: true })
  city: string | null;

  /** "grass", "artificial turf"… Los partidos no la traen; vendrá de /venues. */
  @Column({ type: 'varchar', length: 50, nullable: true })
  surface: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'datetime' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'datetime' })
  updatedAt: Date;
}
