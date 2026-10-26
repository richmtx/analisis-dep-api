import { Module } from '@nestjs/common';
import { ApiFootballModule } from '../api-football/api-football.module';
import { HealthController } from './health.controller';
import { HealthService } from './health.service';

@Module({
  imports: [ApiFootballModule],
  controllers: [HealthController],
  providers: [HealthService],
})
export class HealthModule {}
