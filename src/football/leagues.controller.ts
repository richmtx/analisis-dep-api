import { Controller, Get, Param, ParseIntPipe } from '@nestjs/common';
import { LeagueOverview, SeasonView, SeasonsService } from './seasons.service';

@Controller('leagues')
export class LeaguesController {
  constructor(private readonly seasons: SeasonsService) {}

  /**
   * Catálogo de ligas soportadas, en el orden de las pestañas, con su temporada
   * actual y el próximo día con partidos (hora de México).
   */
  @Get()
  list(): Promise<LeagueOverview[]> {
    return this.seasons.overview();
  }

  /** Temporadas guardadas de la liga (id de API-Football), de la más reciente a la más antigua. */
  @Get(':id/seasons')
  listSeasons(@Param('id', ParseIntPipe) id: number): Promise<SeasonView[]> {
    return this.seasons.listForLeague(id);
  }
}
