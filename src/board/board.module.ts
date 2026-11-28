import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { FootballModule } from '../football/football.module';
import { OddsModule } from '../odds/odds.module';
import { PreMatchPrediction } from '../predictions/entities/pre-match-prediction.entity';
import { PredictionsModule } from '../predictions/predictions.module';
import { AnalysisService } from './analysis.service';
import { BoardController } from './board.controller';
import { BoardService } from './board.service';

@Module({
  imports: [
    FootballModule,
    PredictionsModule,
    OddsModule,
    TypeOrmModule.forFeature([PreMatchPrediction]),
  ],
  controllers: [BoardController],
  providers: [BoardService, AnalysisService],
})
export class BoardModule {}
