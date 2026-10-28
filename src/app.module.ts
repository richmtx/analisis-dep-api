import { Module } from '@nestjs/common';
import { ApiFootballModule } from './api-football/api-football.module';
import { BoardModule } from './board/board.module';
import { AppConfigModule } from './config/config.module';
import { DatabaseModule } from './database/database.module';
import { FootballModule } from './football/football.module';
import { HealthModule } from './health/health.module';
import { IngestionModule } from './ingestion/ingestion.module';
import { PredictionsModule } from './predictions/predictions.module';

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
  ],
})
export class AppModule {}
