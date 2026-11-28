import { Module } from '@nestjs/common';
import { ApiFootballModule } from '../api-football/api-football.module';
import { FootballModule } from '../football/football.module';
import { IngestionController } from './ingestion.controller';
import { IngestionService } from './ingestion.service';

@Module({
  imports: [ApiFootballModule, FootballModule],
  controllers: [IngestionController],
  providers: [IngestionService],
  exports: [IngestionService],
})
export class IngestionModule {}
