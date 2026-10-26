import { Controller, Get, Query } from '@nestjs/common';
import { ListFixturesQuery } from './dto/list-fixtures.query';
import { FixtureView, FixturesService } from './fixtures.service';

@Controller('fixtures')
export class FixturesController {
  constructor(private readonly fixtures: FixturesService) {}

  /** Partidos guardados en MySQL, ordenados por fecha. No llama a API-Football. */
  @Get()
  list(@Query() query: ListFixturesQuery): Promise<FixtureView[]> {
    return this.fixtures.list(query);
  }
}
