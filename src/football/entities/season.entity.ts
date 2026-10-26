import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm';
import { Competition } from './competition.entity';

/** Temporada de una competición. En Liga MX, 2024 = Apertura 2024 + Clausura 2025. */
@Entity('seasons')
@Unique('uq_seasons_competition_year', ['competitionId', 'year'])
export class Season {
  @PrimaryGeneratedColumn({ unsigned: true })
  id: number;

  @Column({ name: 'competition_id', unsigned: true })
  competitionId: number;

  @ManyToOne(() => Competition, (competition) => competition.seasons, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'competition_id' })
  competition: Competition;

  @Column({ type: 'smallint', unsigned: true })
  year: number;

  /** YYYY-MM-DD */
  @Column({ name: 'start_date', type: 'date' })
  startDate: string;

  /** YYYY-MM-DD */
  @Column({ name: 'end_date', type: 'date' })
  endDate: string;

  @Column({ name: 'is_current', default: false })
  isCurrent: boolean;

  @CreateDateColumn({ name: 'created_at', type: 'datetime' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'datetime' })
  updatedAt: Date;
}
