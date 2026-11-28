import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ApiFootballModule } from '../api-football/api-football.module';
import { Fixture } from '../football/entities/fixture.entity';
import { IngestionModule } from '../ingestion/ingestion.module';
import { PreMatchPrediction } from '../predictions/entities/pre-match-prediction.entity';
import { PredictionsModule } from '../predictions/predictions.module';
import { SyncRun } from './entities/sync-run.entity';
import { SyncController } from './sync.controller';
import { SyncService } from './sync.service';

/** Tareas programadas: sincronización de la temporada actual y predicciones previas. */
@Module({
  imports: [
    ApiFootballModule,
    IngestionModule,
    PredictionsModule,
    TypeOrmModule.forFeature([SyncRun, Fixture, PreMatchPrediction]),
  ],
  controllers: [SyncController],
  providers: [SyncService],
})
export class SyncModule {}
