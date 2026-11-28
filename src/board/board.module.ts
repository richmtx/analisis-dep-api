import { Module } from '@nestjs/common';
import { FootballModule } from '../football/football.module';
import { OddsModule } from '../odds/odds.module';
import { PredictionsModule } from '../predictions/predictions.module';
import { AnalysisService } from './analysis.service';
import { BoardController } from './board.controller';
import { BoardService } from './board.service';

@Module({
  imports: [FootballModule, PredictionsModule, OddsModule],
  controllers: [BoardController],
  providers: [BoardService, AnalysisService],
})
export class BoardModule {}
