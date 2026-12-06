import { Controller, Get, Query } from '@nestjs/common';
import { PerformanceQuery } from './dto/performance.query';
import { PerformanceService } from './performance.service';
import type { PerformanceResponse } from './performance.types';

@Controller('performance')
export class PerformanceController {
  constructor(private readonly performance: PerformanceService) {}

  /**
   * GET /api/performance?league=262
   * Página "Desempeño del modelo": evaluación histórica (del servicio de
   * modelos, en caché) y desempeño real de la bitácora. league es opcional.
   */
  @Get()
  get(@Query() q: PerformanceQuery): Promise<PerformanceResponse> {
    return this.performance.get(q.league);
  }
}
