import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ApiFootballModule } from '../api-football/api-football.module';
import { Competition } from '../football/entities/competition.entity';
import { Season } from '../football/entities/season.entity';
import { Team } from '../football/entities/team.entity';
import { Standings } from './standings.entity';
import { StandingsService } from './standings.service';

/** Tablas de posiciones de la temporada actual de las seis ligas. */
@Module({
  imports: [
    ApiFootballModule,
    TypeOrmModule.forFeature([Standings, Competition, Season, Team]),
  ],
  providers: [StandingsService],
  exports: [StandingsService],
})
export class StandingsModule {}
