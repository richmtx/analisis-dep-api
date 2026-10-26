import { Module } from '@nestjs/common';
import { ApiFootballModule } from './api-football/api-football.module';
import { AppConfigModule } from './config/config.module';
import { DatabaseModule } from './database/database.module';
import { HealthModule } from './health/health.module';

@Module({
  imports: [AppConfigModule, DatabaseModule, ApiFootballModule, HealthModule],
})
export class AppModule {}
