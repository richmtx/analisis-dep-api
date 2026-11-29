import { Controller, Get, Query } from '@nestjs/common';
import {
  JournalMarketsQuery,
  JournalMarketsSummaryQuery,
} from './dto/journal-markets.query';
import { JournalQuery } from './dto/journal.query';
import { JournalMarketsService } from './journal-markets.service';
import {
  JournalMarketsPage,
  JournalMarketsSummary,
} from './journal-markets.types';
import { JournalService } from './journal.service';
import { JournalPage } from './journal.types';

@Controller('journal')
export class JournalController {
  constructor(
    private readonly journal: JournalService,
    private readonly markets: JournalMarketsService,
  ) {}

  /**
   * GET /api/journal?league=39&season=2026&group=upcoming&page=1&pageSize=50
   * Bitácora de pronósticos previos con su resultado y métricas. league y season
   * son opcionales.
   */
  @Get()
  list(@Query() query: JournalQuery): Promise<JournalPage> {
    return this.journal.list(query);
  }

  /**
   * GET /api/journal/markets?league=39&season=2026&market=corners&group=finished&page=1&pageSize=20
   * Bitácora de mercados por partido: probabilidad del modelo, resultado real y
   * si se cumplió.
   */
  @Get('markets')
  listMarkets(
    @Query() query: JournalMarketsQuery,
  ): Promise<JournalMarketsPage> {
    return this.markets.list(query);
  }

  /**
   * GET /api/journal/markets/summary?league=39&season=2026&market=corners
   * Por liga, mercado y línea: predicciones calificadas, acierto del lado más
   * probable, log loss, Brier y calibración.
   */
  @Get('markets/summary')
  marketsSummary(
    @Query() query: JournalMarketsSummaryQuery,
  ): Promise<JournalMarketsSummary> {
    return this.markets.summary(query);
  }
}
