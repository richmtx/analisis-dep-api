import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Fixture } from '../football/entities/fixture.entity';
import { JournalModule } from '../journal/journal.module';
import { OddsModule } from '../odds/odds.module';
import { PreMatchPrediction } from '../predictions/entities/pre-match-prediction.entity';
import { PredictionsModule } from '../predictions/predictions.module';
import { PicksController } from './picks.controller';
import { PicksService } from './picks.service';

/** Página "Pronósticos del día" (GET /api/picks). */
@Module({
  imports: [
    PredictionsModule,
    JournalModule,
    OddsModule,
    TypeOrmModule.forFeature([Fixture, PreMatchPrediction]),
  ],
  controllers: [PicksController],
  providers: [PicksService],
})
export class PicksModule {}
