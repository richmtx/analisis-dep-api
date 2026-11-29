import { Controller, Get, Query } from '@nestjs/common';
import { PicksQuery } from './dto/picks.query';
import { PicksService } from './picks.service';
import { PicksResponse } from './picks.types';

@Controller('picks')
export class PicksController {
  constructor(private readonly picks: PicksService) {}

  /**
   * GET /api/picks?date=2026-11-29&league=39&market=corners
   * Pronósticos del día: todos los partidos del día (hora de México) en las seis
   * ligas, con sus mercados aprobados, sus probabilidades y el acierto
   * histórico de cada mercado.
   */
  @Get()
  get(@Query() query: PicksQuery): Promise<PicksResponse> {
    return this.picks.get(query);
  }
}
