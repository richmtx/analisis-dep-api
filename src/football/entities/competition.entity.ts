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

  /**
   * true solo para las seis ligas del catálogo (leagues.catalog.ts). Las copas y
   * competiciones continentales que llegan con los partidos de cada equipo o el
   * historial entre equipos quedan en false: no son ligas de la app ni del modelo.
   */
  @Column({ name: 'is_catalog', default: false })
  isCatalog: boolean;

  @OneToMany(() => Season, (season) => season.competition)
  seasons: Season[];

  @CreateDateColumn({ name: 'created_at', type: 'datetime' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'datetime' })
  updatedAt: Date;
}
