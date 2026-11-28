import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, Max, Min } from 'class-validator';
import { SUPPORTED_LEAGUE_IDS } from '../../football/leagues.catalog';
import { JOURNAL_GROUPS, type JournalGroup } from '../journal-groups';

export class JournalQuery {
  /** Id de la liga en API-Football; sin él, todas las ligas. */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @IsIn(SUPPORTED_LEAGUE_IDS, {
    message: `league solo admite ligas soportadas: ${SUPPORTED_LEAGUE_IDS.join(', ')}`,
  })
  league?: number;

  /** Año de inicio de la temporada (2026 = 2026/27 o Apertura 2026); sin él, todas. */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1900)
  @Max(2100)
  season?: number;

  /**
   * upcoming: pendientes, del más próximo al más lejano (aplazados al final).
   * finished: terminados y excluidos, del más reciente al más antiguo.
   * Sin group: todos, del más reciente al más antiguo.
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
  @Max(200)
  pageSize: number = 50;
}
