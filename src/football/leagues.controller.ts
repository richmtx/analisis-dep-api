import { Controller, Get } from '@nestjs/common';
import { SUPPORTED_LEAGUES, SupportedLeague } from './leagues.catalog';

@Controller('leagues')
export class LeaguesController {
  /** Catálogo de ligas soportadas, en el orden en que se muestran las pestañas. */
  @Get()
  list(): readonly SupportedLeague[] {
    return SUPPORTED_LEAGUES;
  }
}
