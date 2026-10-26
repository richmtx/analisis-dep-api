import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { IngestFixturesDto } from './dto/ingest-fixtures.dto';
import { IngestionService, IngestionSummary } from './ingestion.service';

@Controller('ingestion')
export class IngestionController {
  constructor(private readonly ingestion: IngestionService) {}

  /** Descarga y guarda liga, temporada, equipos, estadios y partidos. */
  @Post('fixtures')
  @HttpCode(HttpStatus.OK)
  ingestFixtures(@Body() dto: IngestFixturesDto): Promise<IngestionSummary> {
    return this.ingestion.ingestFixtures(dto.league, dto.season, dto.force);
  }
}
