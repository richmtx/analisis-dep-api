import { Type } from 'class-transformer';
import { IsDateString, IsInt, Matches, Min } from 'class-validator';

export class BoardQuery {
  /** Id de la liga en API-Football (Liga MX = 262). */
  @Type(() => Number)
  @IsInt()
  @Min(1)
  league: number;

  /** Día en hora de México (America/Mexico_City), formato YYYY-MM-DD. */
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'date debe tener formato YYYY-MM-DD',
  })
  @IsDateString({ strict: true }, { message: 'date no es una fecha válida' })
  date: string;
}
