import { Module } from '@nestjs/common';
import { ApiFootballModule } from '../api-football/api-football.module';
import { IngestionModule } from '../ingestion/ingestion.module';
import { EnrichmentService } from './enrichment.service';

/**
 * Datos extra de API-Football: estadísticas, alineaciones y eventos; partidos de
 * cada equipo en todas las competiciones; historial entre equipos.
 */
@Module({
  imports: [ApiFootballModule, IngestionModule],
  providers: [EnrichmentService],
  exports: [EnrichmentService],
})
export class EnrichmentModule {}
