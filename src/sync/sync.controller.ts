import {
  Body,
  ConflictException,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import { RunSyncDto } from './dto/run-sync.dto';
import { SyncRun } from './entities/sync-run.entity';
import { SyncService } from './sync.service';

@Controller('sync')
export class SyncController {
  constructor(private readonly sync: SyncService) {}

  /** Última corrida y próxima programada de cada tarea, cuota del día y predicciones previas por liga. */
  @Get('status')
  status() {
    return this.sync.getStatus();
  }

  /**
   * Lanza una tarea a mano. Con wait (por omisión) responde 200 con la corrida
   * terminada; con wait: false responde 202 con la corrida en curso. 409 si ya
   * está corriendo.
   */
  @Post('run')
  @HttpCode(HttpStatus.OK)
  async run(
    @Body() dto: RunSyncDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<SyncRun> {
    const req = await this.sync.requestRun(dto.task, 'manual');
    if (!req.started) {
      throw new ConflictException({
        statusCode: 409,
        error: 'Tarea en curso',
        message: `La tarea ${dto.task} ya está corriendo desde ${req.runningSince?.toISOString() ?? '?'}; espera a que termine.`,
      });
    }
    if (dto.wait === false) {
      res.status(HttpStatus.ACCEPTED);
      return req.run;
    }
    return req.done;
  }
}
