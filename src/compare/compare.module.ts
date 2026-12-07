import { Module } from '@nestjs/common';
import { BoardModule } from '../board/board.module';
import { PredictionsModule } from '../predictions/predictions.module';
import { CompareController } from './compare.controller';
import { CompareService } from './compare.service';
import { ModelRatingsCache } from './model-ratings.cache';

/** Página "Comparativa" (GET /api/compare y /api/compare/teams). */
@Module({
  imports: [PredictionsModule, BoardModule],
  controllers: [CompareController],
  providers: [CompareService, ModelRatingsCache],
})
export class CompareModule {}
