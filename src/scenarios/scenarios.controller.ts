import { Body, Controller, Get, HttpCode, Post, Query } from '@nestjs/common';
import { ScenariosService } from './scenarios.service';
import type { ScenarioFixturesResponse } from './scenarios.types';

type Json = Record<string, unknown>;

/**
 * Página "Escenarios". Los cuerpos se validan en el servicio (no con
 * class-validator) para responder un solo mensaje en español que el frontend
 * muestra tal cual.
 */
@Controller('scenarios')
export class ScenariosController {
  constructor(private readonly scenarios: ScenariosService) {}

  /** GET /api/scenarios/simulation?league=39: simulación base del resto de la temporada. */
  @Get('simulation')
  simulation(@Query('league') league: string): Promise<Json> {
    return this.scenarios.simulation(league);
  }

  /** GET /api/scenarios/fixtures?league=39: partidos pendientes por jornada. */
  @Get('fixtures')
  fixtures(@Query('league') league: string): Promise<ScenarioFixturesResponse> {
    return this.scenarios.fixtures(league);
  }

  /** POST /api/scenarios/simulation { league, fixedResults }: escenario «¿y si…?». */
  @Post('simulation')
  @HttpCode(200)
  scenario(@Body() body: unknown): Promise<Json> {
    return this.scenarios.scenario(body);
  }

  /** POST /api/scenarios/hypothetical { league, homeTeamId, awayTeamId, venue } */
  @Post('hypothetical')
  @HttpCode(200)
  hypothetical(@Body() body: unknown): Promise<Json> {
    return this.scenarios.hypothetical(body);
  }
}
