import { Module } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';
import { ApiFootballModule } from './api-football/api-football.module';
import { BoardModule } from './board/board.module';
import { AppConfigModule } from './config/config.module';
import { DatabaseModule } from './database/database.module';
import { FootballModule } from './football/football.module';
import { EnrichmentModule } from './enrichment/enrichment.module';
import { HealthModule } from './health/health.module';
import { IngestionModule } from './ingestion/ingestion.module';
import { JournalModule } from './journal/journal.module';
import { CompareModule } from './compare/compare.module';
import { PerformanceModule } from './performance/performance.module';
import { PicksModule } from './picks/picks.module';
import { PredictionsModule } from './predictions/predictions.module';
import { ScenariosModule } from './scenarios/scenarios.module';
import { SyncModule } from './sync/sync.module';

@Module({
  imports: [
    AppConfigModule,
    DatabaseModule,
    ApiFootballModule,
    HealthModule,
    FootballModule,
    IngestionModule,
    PredictionsModule,
    BoardModule,
    JournalModule,
    PicksModule,
    PerformanceModule,
    CompareModule,
    ScenariosModule,
    EnrichmentModule,
    ScheduleModule.forRoot(),
    SyncModule,
  ],
})
export class AppModule {}
