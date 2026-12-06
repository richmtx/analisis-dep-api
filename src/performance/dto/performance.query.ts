import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional } from 'class-validator';
import { SUPPORTED_LEAGUE_IDS } from '../../football/leagues.catalog';

export class PerformanceQuery {
  /** Id de la liga en API-Football; sin él, todas las ligas. */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @IsIn(SUPPORTED_LEAGUE_IDS, {
    message: `league solo admite ligas soportadas: ${SUPPORTED_LEAGUE_IDS.join(', ')}`,
  })
  league?: number;
}
