import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, Max, Min } from 'class-validator';
import { SUPPORTED_LEAGUE_IDS } from '../../football/leagues.catalog';
import { MARKET_FILTER_VALUES } from '../../predictions/markets/market-catalog';
import { JOURNAL_GROUPS, type JournalGroup } from '../journal-groups';

/** Filtros comunes de la bitácora de mercados. */
export class JournalMarketsSummaryQuery {
  /** Id de la liga en API-Football; sin él, todas las ligas. */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @IsIn(SUPPORTED_LEAGUE_IDS, {
    message: `league solo admite ligas soportadas: ${SUPPORTED_LEAGUE_IDS.join(', ')}`,
  })
  league?: number;

  /** Año de inicio de la temporada; sin él, todas. */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1900)
  @Max(2100)
  season?: number;

  /** Un mercado (corners_home) o una familia (corners); sin él, todos. */
  @IsOptional()
  @IsIn(MARKET_FILTER_VALUES, {
    message: `market debe ser uno de: ${MARKET_FILTER_VALUES.join(', ')}`,
  })
  market?: string;
}

export class JournalMarketsQuery extends JournalMarketsSummaryQuery {
  /**
   * upcoming: sin terminar, del más próximo al más lejano (aplazados al final).
   * finished: terminados y excluidos, del más reciente al más antiguo.
   */
  @IsOptional()
  @IsIn(JOURNAL_GROUPS, {
    message: `group debe ser uno de: ${JOURNAL_GROUPS.join(', ')}`,
  })
  group?: JournalGroup;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize: number = 20;
}
