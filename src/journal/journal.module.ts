import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { OddsSnapshot } from '../odds/entities/odds-snapshot.entity';
import { PreMatchPrediction } from '../predictions/entities/pre-match-prediction.entity';
import { JournalController } from './journal.controller';
import { JournalService } from './journal.service';

/** Bitácora de pronósticos previos (pre_match_predictions). */
@Module({
  imports: [TypeOrmModule.forFeature([PreMatchPrediction, OddsSnapshot])],
  controllers: [JournalController],
  providers: [JournalService],
})
export class JournalModule {}
