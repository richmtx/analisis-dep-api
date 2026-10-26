import {
  Column,
  CreateDateColumn,
  Entity,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { Season } from './season.entity';

/** Liga o copa (Liga MX = 262 en API-Football). */
@Entity('competitions')
export class Competition {
  @PrimaryGeneratedColumn({ unsigned: true })
  id: number;

  @Column({ name: 'api_football_id', unsigned: true, unique: true })
  apiFootballId: number;

  @Column({ length: 100 })
  name: string;

  @Column({ length: 100 })
  country: string;

  /** "League" o "Cup". */
  @Column({ length: 20 })
  type: string;

  @Column({ type: 'varchar', length: 255, nullable: true })
  logo: string | null;

  @OneToMany(() => Season, (season) => season.competition)
  seasons: Season[];

  @CreateDateColumn({ name: 'created_at', type: 'datetime' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'datetime' })
  updatedAt: Date;
}
