import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Competition } from '../football/entities/competition.entity';
import { Fixture } from '../football/entities/fixture.entity';
import { MEXICO_TZ, utcRangeForLocalDay } from '../football/timezone.util';
import { PredictionsService } from '../predictions/predictions.service';
import { toSportEvent } from './board.mappers';
import { DailyBoard } from './board.types';
import { BoardQuery } from './dto/board.query';
import { translateRound } from './round.util';

@Injectable()
export class BoardService {
  constructor(
    @InjectRepository(Competition)
    private readonly competitions: Repository<Competition>,
    @InjectRepository(Fixture)
    private readonly fixtures: Repository<Fixture>,
    private readonly predictions: PredictionsService,
  ) {}

  /**
   * Cartelera del día (hora de México). Si el modelo no responde o no tiene
   * modelo para la liga, igual devuelve los partidos con probabilidades en null.
   */
  async getBoard({ league, date }: BoardQuery): Promise<DailyBoard> {
    const competition = await this.competitions.findOne({
      where: { apiFootballId: league },
    });
    if (!competition) {
      throw new NotFoundException(
        `La competición ${league} no está cargada; usa POST /api/ingestion/fixtures.`,
      );
    }

    const { start, end } = utcRangeForLocalDay(date, MEXICO_TZ);
    const fixtures = await this.fixtures
      .createQueryBuilder('f')
      .innerJoinAndSelect('f.homeTeam', 'home')
      .innerJoinAndSelect('f.awayTeam', 'away')
      .leftJoinAndSelect('f.venue', 'v')
      .where('f.competitionId = :cid', { cid: competition.id })
      .andWhere('f.kickoffAt >= :start AND f.kickoffAt < :end', { start, end })
      .orderBy('f.kickoffAt', 'ASC')
      .addOrderBy('f.id', 'ASC')
      .getMany();

    const result = await this.predictions.getForFixtures(fixtures);

    const timestamps = fixtures.map((f) => f.updatedAt.getTime());
    const events = fixtures.map((f) => {
      if (!result.available) return toSportEvent(f, null, null);
      const stored = result.predictions.get(f.id);
      if (stored) timestamps.push(stored.computedAt.getTime());
      const error = result.errors.get(f.id);
      return toSportEvent(
        f,
        stored?.prediction ?? null,
        error ? { code: error.code, message: error.message } : null,
      );
    });

    const rounds = [...new Set(fixtures.map((f) => translateRound(f.round)))];
    return {
      date,
      sport: 'futbol',
      competition: competition.name,
      round: rounds.join(' / '),
      updatedAt: new Date(
        timestamps.length ? Math.max(...timestamps) : Date.now(),
      ).toISOString(),
      events,
      modelAvailable: result.available,
      modelVersion: result.available
        ? (result.modelVersions.get(competition.apiFootballId) ?? null)
        : null,
      modelUnavailableReason: result.available ? null : result.reason,
    };
  }
}
