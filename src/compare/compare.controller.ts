import { Controller, Get, Query } from '@nestjs/common';
import { CompareQuery, CompareTeamsQuery } from './dto/compare.query';
import { CompareService } from './compare.service';
import type { CompareResponse, CompareTeamsResponse } from './compare.types';

/** Página "Comparativa": dos equipos de la misma liga lado a lado. */
@Controller('compare')
export class CompareController {
  constructor(private readonly compare: CompareService) {}

  /** GET /api/compare/teams?league=262: equipos de la temporada actual para los selectores. */
  @Get('teams')
  teams(@Query() q: CompareTeamsQuery): Promise<CompareTeamsResponse> {
    return this.compare.teams(q.league);
  }

  /** GET /api/compare?league=262&teamA=2295&teamB=2287&last=season */
  @Get()
  get(@Query() q: CompareQuery): Promise<CompareResponse> {
    return this.compare.compare(q.league, q.teamA, q.teamB, q.last);
  }
}
