import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { FootballModule } from '../football/football.module';
import { OddsSnapshot } from '../odds/entities/odds-snapshot.entity';
import { OddsModule } from '../odds/odds.module';
import { StandingsModule } from '../standings/standings.module';
import { FixtureEvent } from '../enrichment/entities/fixture-event.entity';
import { FixtureLineup } from '../enrichment/entities/fixture-lineup.entity';
import { FixtureTeamStats } from '../enrichment/entities/fixture-team-stats.entity';
import { PreMatchPrediction } from '../predictions/entities/pre-match-prediction.entity';
import { PredictionsModule } from '../predictions/predictions.module';
import { AnalysisService } from './analysis.service';
import { BoardController } from './board.controller';
import { BoardService } from './board.service';
import { FullAnalysisService } from './full-analysis.service';

@Module({
  imports: [
    FootballModule,
    PredictionsModule,
    OddsModule,
    TypeOrmModule.forFeature([
      PreMatchPrediction,
      FixtureTeamStats,
      FixtureLineup,
      FixtureEvent,
      OddsSnapshot,
    ]),
    StandingsModule,
  ],
  controllers: [BoardController],
  providers: [BoardService, AnalysisService, FullAnalysisService],
  exports: [AnalysisService],
})
export class BoardModule {}
