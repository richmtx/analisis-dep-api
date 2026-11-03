import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Competition } from './entities/competition.entity';
import { Fixture } from './entities/fixture.entity';
import { Season } from './entities/season.entity';
import { Team } from './entities/team.entity';
import { Venue } from './entities/venue.entity';
import { FixturesController } from './fixtures.controller';
import { FixturesService } from './fixtures.service';
import { LeaguesController } from './leagues.controller';

@Module({
  imports: [
    TypeOrmModule.forFeature([Competition, Season, Team, Venue, Fixture]),
  ],
  controllers: [FixturesController, LeaguesController],
  providers: [FixturesService],
  exports: [TypeOrmModule],
})
export class FootballModule {}
