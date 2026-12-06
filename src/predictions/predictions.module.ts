import { HttpModule } from '@nestjs/axios';
import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ModelServiceConfig } from '../config/configuration';
import { OddsModule } from '../odds/odds.module';
import { Competition } from '../football/entities/competition.entity';
import { Fixture } from '../football/entities/fixture.entity';
import { FixtureTeamStats } from '../enrichment/entities/fixture-team-stats.entity';
import { PreMatchMarketPrediction } from './entities/pre-match-market-prediction.entity';
import { PreMatchPrediction } from './entities/pre-match-prediction.entity';
import { MarketJournalService } from './market-journal.service';
import { Prediction } from './entities/prediction.entity';
import { ModelServiceClient } from './model-service.client';
import { PredictionsService } from './predictions.service';

@Module({
  imports: [
    HttpModule.registerAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        baseURL: config.getOrThrow<ModelServiceConfig>('modelService').url,
        // El primer ajuste de un día puede tardar varios segundos.
        timeout: 60000,
      }),
    }),
    OddsModule,
    TypeOrmModule.forFeature([
      Prediction,
      PreMatchPrediction,
      PreMatchMarketPrediction,
      FixtureTeamStats,
      Competition,
      Fixture,
    ]),
  ],
  providers: [ModelServiceClient, PredictionsService, MarketJournalService],
  exports: [PredictionsService, MarketJournalService, ModelServiceClient],
})
export class PredictionsModule {}
