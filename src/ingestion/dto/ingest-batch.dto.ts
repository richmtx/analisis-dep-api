import {
  ArrayMaxSize,
  ArrayNotEmpty,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  Max,
  Min,
} from 'class-validator';
import { SUPPORTED_LEAGUE_IDS } from '../../football/leagues.catalog';

export class IngestBatchDto {
  /** Ids de API-Football; solo ligas del catálogo (GET /api/leagues). */
  @IsArray()
  @ArrayNotEmpty()
  @IsInt({ each: true })
  @IsIn(SUPPORTED_LEAGUE_IDS, {
    each: true,
    message: `leagues solo admite ligas soportadas: ${SUPPORTED_LEAGUE_IDS.join(', ')}`,
  })
  leagues: number[];

  /** Años de inicio de temporada. Las disponibles dependen del plan de API-Football; ingestFixtures valida contra GET /leagues. */
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(10)
  @IsInt({ each: true })
  @Min(1900, { each: true })
  @Max(2100, { each: true })
  seasons: number[];

  /** true ignora la caché de 24 h y vuelve a pedir todo a la API. */
  @IsOptional()
  @IsBoolean()
  force?: boolean = false;
}
