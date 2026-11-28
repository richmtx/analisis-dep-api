import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { Competition } from '../football/entities/competition.entity';
import { Fixture } from '../football/entities/fixture.entity';
import { SeasonsService } from '../football/seasons.service';
import { MEXICO_TZ, utcRangeForLocalDay } from '../football/timezone.util';
import { OddsService } from '../odds/odds.service';
import { PreMatchPrediction } from '../predictions/entities/pre-match-prediction.entity';
import { ModelPrediction } from '../predictions/model-service.types';
import { PredictionsService } from '../predictions/predictions.service';
import { resolveMarket, toSportEvent } from './board.mappers';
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
    private readonly odds: OddsService,
    private readonly seasons: SeasonsService,
    @InjectRepository(PreMatchPrediction)
    private readonly preMatch: Repository<PreMatchPrediction>,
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
      .innerJoinAndSelect('f.season', 's')
      .leftJoinAndSelect('f.venue', 'v')
      .where('f.competitionId = :cid', { cid: competition.id })
      .andWhere('f.kickoffAt >= :start AND f.kickoffAt < :end', { start, end })
      .orderBy('f.kickoffAt', 'ASC')
      .addOrderBy('f.id', 'ASC')
      .getMany();

    const current = fixtures.filter((f) => f.season.isCurrent);
    const [result, snapshots, season] = await Promise.all([
      this.predictions.getForFixtures(fixtures),
      this.odds.latestBefore(current),
      this.seasons.forBoardDate(
        competition.apiFootballId,
        competition.id,
        date,
        [...new Set(fixtures.map((f) => f.seasonId))],
      ),
    ]);
    // Después de getForFixtures: si acaba de guardar un pronóstico previo, ya cuenta.
    const withPreMatch = new Set(
      current.length
        ? (
            await this.preMatch.find({
              select: { fixtureId: true },
              where: { fixtureId: In(current.map((f) => f.id)) },
            })
          ).map((p) => p.fixtureId)
        : [],
    );
    const preMatchOf = (f: Fixture) =>
      f.season.isCurrent ? withPreMatch.has(f.id) : null;
    const marketOf = (f: Fixture, p: ModelPrediction | null) =>
      resolveMarket(f.season.isCurrent, p, snapshots.get(f.id) ?? null);

    const timestamps = fixtures.map((f) => f.updatedAt.getTime());
    const events = fixtures.map((f) => {
      if (!result.available) {
        return toSportEvent(f, null, null, marketOf(f, null), preMatchOf(f));
      }
      const stored = result.predictions.get(f.id);
      if (stored) timestamps.push(stored.computedAt.getTime());
      const error = result.errors.get(f.id);
      const prediction = stored?.prediction ?? null;
      return toSportEvent(
        f,
        prediction,
        error ? { code: error.code, message: error.message } : null,
        marketOf(f, prediction),
        preMatchOf(f),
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
      season,
      isCurrentSeason: season?.isCurrent ?? false,
    };
  }
}
