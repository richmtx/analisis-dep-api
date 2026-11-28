import { Controller, Get, Query } from '@nestjs/common';
import { JournalQuery } from './dto/journal.query';
import { JournalService } from './journal.service';
import { JournalPage } from './journal.types';

@Controller('journal')
export class JournalController {
  constructor(private readonly journal: JournalService) {}

  /**
   * GET /api/journal?league=39&season=2026&group=upcoming&page=1&pageSize=50
   * Bitácora de pronósticos previos con su resultado y métricas. league y season
   * son opcionales.
   */
  @Get()
  list(@Query() query: JournalQuery): Promise<JournalPage> {
    return this.journal.list(query);
  }
}
