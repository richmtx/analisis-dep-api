import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { IngestBatchDto } from './dto/ingest-batch.dto';
import { IngestFixturesDto } from './dto/ingest-fixtures.dto';
import {
  BatchSummary,
  IngestionService,
  IngestionSummary,
} from './ingestion.service';

@Controller('ingestion')
export class IngestionController {
  constructor(private readonly ingestion: IngestionService) {}

  /** Descarga y guarda liga, temporada, equipos, estadios y partidos. */
  @Post('fixtures')
  @HttpCode(HttpStatus.OK)
  ingestFixtures(@Body() dto: IngestFixturesDto): Promise<IngestionSummary> {
    return this.ingestion.ingestFixtures(dto.league, dto.season, dto.force);
  }

  /**
   * Varias ligas y temporadas en orden. Revisa antes con /status que alcancen las
   * solicitudes del día; si no, responde 409 sin gastar ninguna.
   */
  @Post('fixtures/batch')
  @HttpCode(HttpStatus.OK)
  ingestBatch(@Body() dto: IngestBatchDto): Promise<BatchSummary> {
    return this.ingestion.ingestBatch(dto.leagues, dto.seasons, dto.force);
  }
}
