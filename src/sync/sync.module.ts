import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ApiFootballModule } from '../api-football/api-football.module';
import { Fixture } from '../football/entities/fixture.entity';
import { FootballModule } from '../football/football.module';
import { EnrichmentModule } from '../enrichment/enrichment.module';
import { IngestionModule } from '../ingestion/ingestion.module';
import { StandingsModule } from '../standings/standings.module';
import { OddsModule } from '../odds/odds.module';
import { PreMatchPrediction } from '../predictions/entities/pre-match-prediction.entity';
import { PredictionsModule } from '../predictions/predictions.module';
import { SyncRun } from './entities/sync-run.entity';
import { SyncController } from './sync.controller';
import { LiveService } from './live.service';
import { SyncService } from './sync.service';

/** Tareas programadas: temporada actual, predicciones previas y cuotas diarias. */
@Module({
  imports: [
    ApiFootballModule,
    FootballModule,
    IngestionModule,
    StandingsModule,
    EnrichmentModule,
    OddsModule,
    PredictionsModule,
    TypeOrmModule.forFeature([SyncRun, Fixture, PreMatchPrediction]),
  ],
  controllers: [SyncController],
  providers: [SyncService, LiveService],
})
export class SyncModule {}
