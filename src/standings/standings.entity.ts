import {
  Column,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';
import { Competition } from '../football/entities/competition.entity';
import { Season } from '../football/entities/season.entity';
import type { StandingsGroup } from './standings-parser';

/**
 * Tabla de posiciones de una temporada (GET /standings), la última descargada.
 * Se reemplaza en cada descarga; las anteriores quedan en api_raw_responses.
 */
@Entity('standings')
@Unique('uq_standings_season', ['seasonId'])
export class Standings {
  @PrimaryGeneratedColumn({ unsigned: true })
  id: number;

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

  /** Cuándo se descargó de API-Football. */
  @Column({ name: 'fetched_at', type: 'datetime', precision: 3 })
  fetchedAt: Date;

  /** Grupos o fases (Liga MX: "Liga MX: Apertura", "Liga MX: Clausura"…), ya convertidos. */
  @Column({ type: 'json' })
  groups: StandingsGroup[];

  /** api_raw_responses.id de la respuesta de la que salió. */
  @Column({ name: 'raw_response_id', type: 'int', unsigned: true })
  rawResponseId: number;
}
