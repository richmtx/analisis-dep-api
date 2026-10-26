import { Type } from 'class-transformer';
import {
  IsDateString,
  IsInt,
  IsOptional,
  Matches,
  Max,
  Min,
} from 'class-validator';

export class ListFixturesQuery {
  /** Id de la liga en API-Football (Liga MX = 262). */
  @Type(() => Number)
  @IsInt()
  @Min(1)
  league: number;

  @Type(() => Number)
  @IsInt()
  @Min(1900)
  @Max(2100)
  season: number;

  /** Día en hora de México (America/Mexico_City), formato YYYY-MM-DD. */
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'date debe tener formato YYYY-MM-DD',
  })
  @IsDateString({ strict: true }, { message: 'date no es una fecha válida' })
  date?: string;
}
