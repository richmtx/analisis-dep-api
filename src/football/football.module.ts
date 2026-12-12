import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Competition } from './entities/competition.entity';
import { Fixture } from './entities/fixture.entity';
import { Season } from './entities/season.entity';
import { Team } from './entities/team.entity';
import { Venue } from './entities/venue.entity';
import { FixtureResultEvents } from './fixture-result';
import { FixturesController } from './fixtures.controller';
import { FixturesService } from './fixtures.service';
import { LeaguesController } from './leagues.controller';
import { SeasonsService } from './seasons.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([Competition, Season, Team, Venue, Fixture]),
  ],
  controllers: [FixturesController, LeaguesController],
  providers: [FixturesService, SeasonsService, FixtureResultEvents],
  exports: [TypeOrmModule, SeasonsService, FixtureResultEvents],
})
export class FootballModule {}
