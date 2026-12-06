import { Module } from '@nestjs/common';
import { JournalModule } from '../journal/journal.module';
import { PredictionsModule } from '../predictions/predictions.module';
import { PerformanceController } from './performance.controller';
import { PerformanceService } from './performance.service';

/** Página "Desempeño del modelo" (GET /api/performance). */
@Module({
  imports: [PredictionsModule, JournalModule],
  controllers: [PerformanceController],
  providers: [PerformanceService],
})
export class PerformanceModule {}
