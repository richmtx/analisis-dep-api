import { Module } from '@nestjs/common';
import { FootballModule } from '../football/football.module';
import { PredictionsModule } from '../predictions/predictions.module';
import { ScenarioCache } from './scenarios.cache';
import { ScenariosController } from './scenarios.controller';
import { ScenariosData } from './scenarios.data';
import { ScenariosService } from './scenarios.service';

/** Página "Escenarios" (/api/scenarios/*). */
@Module({
  imports: [PredictionsModule, FootballModule],
  controllers: [ScenariosController],
  providers: [ScenariosService, ScenariosData, ScenarioCache],
})
export class ScenariosModule {}
