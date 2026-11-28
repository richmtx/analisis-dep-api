import { IsBoolean, IsInt, IsOptional, Max, Min } from 'class-validator';

export class IngestFixturesDto {
  /** Id de la liga en API-Football (Liga MX = 262). */
  @IsInt()
  @Min(1)
  league: number;

  /** Año de inicio de la temporada. Las disponibles dependen del plan de API-Football; ingestFixtures valida contra GET /leagues. */
  @IsInt()
  @Min(1900)
  @Max(2100)
  season: number;

  /** true ignora la caché de 24 h y vuelve a pedir a la API. */
  @IsOptional()
  @IsBoolean()
  force?: boolean = false;
}
