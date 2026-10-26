import { Module } from '@nestjs/common';
import { ApiFootballModule } from './api-football/api-football.module';
import { AppConfigModule } from './config/config.module';
import { DatabaseModule } from './database/database.module';
import { FootballModule } from './football/football.module';
import { HealthModule } from './health/health.module';
import { IngestionModule } from './ingestion/ingestion.module';

@Module({
  imports: [
    AppConfigModule,
    DatabaseModule,
    ApiFootballModule,
    HealthModule,
    FootballModule,
    IngestionModule,
  ],
})
export class AppModule {}
