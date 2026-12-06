import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { FixtureTeamStats } from '../enrichment/entities/fixture-team-stats.entity';
import { Fixture } from '../football/entities/fixture.entity';
import { OddsSnapshot } from '../odds/entities/odds-snapshot.entity';
import { PreMatchMarketPrediction } from '../predictions/entities/pre-match-market-prediction.entity';
import { PreMatchPrediction } from '../predictions/entities/pre-match-prediction.entity';
import { JournalMarketsService } from './journal-markets.service';
import { JournalController } from './journal.controller';
import { JournalService } from './journal.service';

/** Bitácora de pronósticos previos (1X2) y de mercados. */
@Module({
  imports: [
    TypeOrmModule.forFeature([
      PreMatchPrediction,
      PreMatchMarketPrediction,
      OddsSnapshot,
      Fixture,
      FixtureTeamStats,
    ]),
  ],
  controllers: [JournalController],
  providers: [JournalService, JournalMarketsService],
  exports: [JournalMarketsService, JournalService],
})
export class JournalModule {}
