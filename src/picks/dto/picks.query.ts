import { Type } from 'class-transformer';
import {
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  Matches,
} from 'class-validator';
import { SUPPORTED_LEAGUE_IDS } from '../../football/leagues.catalog';
import { MARKET_FILTER_VALUES } from '../../predictions/markets/market-catalog';

export class PicksQuery {
  /** Día en hora de México (America/Mexico_City), YYYY-MM-DD. Sin él, hoy en México. */
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'date debe tener formato YYYY-MM-DD',
  })
  @IsDateString({ strict: true }, { message: 'date no es una fecha válida' })
  date?: string;

  /** Id de la liga en API-Football; sin él, las seis ligas. */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @IsIn(SUPPORTED_LEAGUE_IDS, {
    message: `league solo admite ligas soportadas: ${SUPPORTED_LEAGUE_IDS.join(', ')}`,
  })
  league?: number;

  /** Un mercado (corners_home) o una familia (corners); sin él, todos. */
  @IsOptional()
  @IsIn(MARKET_FILTER_VALUES, {
    message: `market debe ser uno de: ${MARKET_FILTER_VALUES.join(', ')}`,
  })
  market?: string;
}
