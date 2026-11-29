import { Controller, Get, Param, ParseIntPipe, Query } from '@nestjs/common';
import { AnalysisService } from './analysis.service';
import { FullAnalysisService } from './full-analysis.service';
import { FullAnalysis } from './full-analysis.types';
import { BoardService } from './board.service';
import { DailyBoard, EventAnalysis } from './board.types';
import { BoardQuery } from './dto/board.query';

@Controller()
export class BoardController {
  constructor(
    private readonly board: BoardService,
    private readonly analysis: AnalysisService,
    private readonly full: FullAnalysisService,
  ) {}

  /** GET /api/board?league=262&date=YYYY-MM-DD (fecha en hora de México). */
  @Get('board')
  getBoard(@Query() query: BoardQuery): Promise<DailyBoard> {
    return this.board.getBoard(query);
  }

  /** GET /api/fixtures/:id/analysis (id interno del partido). */
  @Get('fixtures/:id/analysis')
  getAnalysis(@Param('id', ParseIntPipe) id: number): Promise<EventAnalysis> {
    return this.analysis.getAnalysis(id);
  }

  /**
   * GET /api/fixtures/:id/full: todo lo de /analysis más mercados de
   * Dixon-Coles, tabla de posiciones, estadísticas comparadas, historia del
   * mercado, lo que pasó en el partido y los últimos 10 enfrentamientos.
   */
  @Get('fixtures/:id/full')
  getFull(@Param('id', ParseIntPipe) id: number): Promise<FullAnalysis> {
    return this.full.getFull(id);
  }
}
