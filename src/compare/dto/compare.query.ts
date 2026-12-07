import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, Min } from 'class-validator';
import { SUPPORTED_LEAGUE_IDS } from '../../football/leagues.catalog';
import { LAST_OPTIONS, type LastOption } from '../compare-stats';

const LEAGUE_MESSAGE = `league solo admite ligas soportadas: ${SUPPORTED_LEAGUE_IDS.join(', ')}`;

export class CompareTeamsQuery {
  /** Id de la liga en API-Football. */
  @Type(() => Number)
  @IsInt({ message: 'league es obligatorio y debe ser un número entero' })
  @IsIn(SUPPORTED_LEAGUE_IDS, { message: LEAGUE_MESSAGE })
  league: number;
}

export class CompareQuery extends CompareTeamsQuery {
  /** Id de API-Football del primer equipo. */
  @Type(() => Number)
  @IsInt({ message: 'teamA es obligatorio: id de API-Football del equipo' })
  @Min(1)
  teamA: number;

  /** Id de API-Football del segundo equipo. */
  @Type(() => Number)
  @IsInt({ message: 'teamB es obligatorio: id de API-Football del equipo' })
  @Min(1)
  teamB: number;

  @IsOptional()
  @IsIn(LAST_OPTIONS, {
    message: `last debe ser uno de: ${LAST_OPTIONS.join(', ')}`,
  })
  last: LastOption = 'season';
}
