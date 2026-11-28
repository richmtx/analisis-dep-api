import {
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, LessThan, Repository } from 'typeorm';
import { Fixture } from '../football/entities/fixture.entity';
import { OddsService } from '../odds/odds.service';
import { PredictionsService } from '../predictions/predictions.service';
import { outcomeProbabilities, resolveMarket } from './board.mappers';
import { EventAnalysis } from './board.types';
import {
  FINISHED_STATUSES,
  FORM_LENGTH,
  FormMatch,
  recentForm,
} from './form.util';

@Injectable()
export class AnalysisService {
  constructor(
    @InjectRepository(Fixture)
    private readonly fixtures: Repository<Fixture>,
    private readonly predictions: PredictionsService,
    private readonly odds: OddsService,
  ) {}

  /** Análisis de un partido por id interno. 503 si el servicio de modelos no responde. */
  async getAnalysis(id: number): Promise<EventAnalysis> {
    const fixture = await this.fixtures.findOne({
      where: { id },
      relations: { competition: true, season: true },
    });
    if (!fixture) {
      throw new NotFoundException(`No existe el partido con id ${id}.`);
    }

    const result = await this.predictions.getForFixtures([fixture]);
    if (!result.available) {
      throw new ServiceUnavailableException(
        `El servicio de modelos no está disponible, intenta más tarde. Detalle: ${result.reason}`,
      );
    }

    const [homeForm, awayForm] = await Promise.all([
      this.formFor(fixture.homeTeamId, fixture.kickoffAt),
      this.formFor(fixture.awayTeamId, fixture.kickoffAt),
    ]);

    const p = result.predictions.get(fixture.id)?.prediction ?? null;
    const snapshot = fixture.season.isCurrent
      ? ((await this.odds.latestBefore([fixture])).get(fixture.id) ?? null)
      : null;
    const market = resolveMarket(fixture.season.isCurrent, p, snapshot);
    const error = result.errors.get(fixture.id);
    const dc = p?.dixon_coles;

    return {
      eventId: String(fixture.id),
      confidenceLevel: null,
      intervals: null,
      expected: dc
        ? {
            label: 'Goles esperados',
            home: dc.expected_goals.home,
            away: dc.expected_goals.away,
          }
        : null,
      propositions: dc
        ? [
            {
              id: 'over-2-5',
              label: 'Más de 2.5 goles',
              probability: dc.over_2_5,
            },
            { id: 'btts', label: 'Ambos anotan', probability: dc.btts },
          ]
        : [],
      likelyScores: dc ? dc.top_scores.slice(0, 4) : [],
      form: { home: homeForm, away: awayForm },
      keyFactors: null,
      absences: null,
      weather: null,
      probabilities: outcomeProbabilities(p, market),
      marketSource: market?.source ?? null,
      elo: p ? p.elo : null,
      modelVersion:
        result.modelVersions.get(fixture.competition.apiFootballId) ?? null,
      modelError: error ? { code: error.code, message: error.message } : null,
    };
  }

  private async formFor(teamId: number, before: Date) {
    const where = {
      statusShort: In([...FINISHED_STATUSES]),
      kickoffAt: LessThan(before),
    };
    // Se piden de más por si alguno terminado no trae el marcador del tiempo regular.
    const matches: FormMatch[] = await this.fixtures.find({
      select: {
        kickoffAt: true,
        statusShort: true,
        homeTeamId: true,
        awayTeamId: true,
        fulltimeHome: true,
        fulltimeAway: true,
      },
      where: [
        { ...where, homeTeamId: teamId },
        { ...where, awayTeamId: teamId },
      ],
      order: { kickoffAt: 'DESC' },
      take: FORM_LENGTH * 2,
    });
    return recentForm(teamId, matches, before);
  }
}
