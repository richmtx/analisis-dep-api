import {
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, LessThan, Repository } from 'typeorm';
import { FixtureTeamStats } from '../enrichment/entities/fixture-team-stats.entity';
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
import {
  HistoryMatch,
  averageStats,
  buildAllCompetitionsForm,
  buildHeadToHead,
} from './match-history.util';

/** Partidos de la forma en todas las competiciones. */
const ALL_FORM_LENGTH = 10;
/** Enfrentamientos que se muestran. */
const H2H_LENGTH = 5;
/** Partidos de liga para promediar estadísticas. */
const STATS_LENGTH = 5;

@Injectable()
export class AnalysisService {
  constructor(
    @InjectRepository(Fixture)
    private readonly fixtures: Repository<Fixture>,
    private readonly predictions: PredictionsService,
    private readonly odds: OddsService,
    @InjectRepository(FixtureTeamStats)
    private readonly teamStats: Repository<FixtureTeamStats>,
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

    const { homeTeamId: h, awayTeamId: a, kickoffAt: k } = fixture;
    const cid = fixture.competitionId;
    const [
      homeForm,
      awayForm,
      homeAll,
      awayAll,
      meetings,
      homeStats,
      awayStats,
    ] = await Promise.all([
      this.formFor(h, k, cid),
      this.formFor(a, k, cid),
      this.historyOf(
        [{ homeTeamId: h }, { awayTeamId: h }],
        k,
        ALL_FORM_LENGTH,
      ),
      this.historyOf(
        [{ homeTeamId: a }, { awayTeamId: a }],
        k,
        ALL_FORM_LENGTH,
      ),
      this.historyOf(
        [
          { homeTeamId: h, awayTeamId: a },
          { homeTeamId: a, awayTeamId: h },
        ],
        k,
        H2H_LENGTH,
      ),
      this.leagueStatsOf(h, cid, k),
      this.leagueStatsOf(a, cid, k),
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
      formAllCompetitions: {
        home: buildAllCompetitionsForm(h, homeAll, k, ALL_FORM_LENGTH),
        away: buildAllCompetitionsForm(a, awayAll, k, ALL_FORM_LENGTH),
      },
      headToHead: buildHeadToHead(h, a, meetings, k, H2H_LENGTH),
      recentLeagueStats: {
        home: averageStats(homeStats),
        away: averageStats(awayStats),
      },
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

  /** Forma solo en la competición del partido (la liga): las copas no cuentan. */
  private async formFor(teamId: number, before: Date, competitionId: number) {
    const where = {
      competitionId,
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

  /**
   * Partidos terminados antes de `before` que cumplen alguna de las condiciones
   * de equipos, en cualquier competición, del más reciente al más antiguo.
   */
  /** Últimos `limit` enfrentamientos entre los equipos del partido, antes de su inicio. */
  async headToHeadFor(
    fixture: { homeTeamId: number; awayTeamId: number; kickoffAt: Date },
    limit: number,
  ) {
    const { homeTeamId: h, awayTeamId: a, kickoffAt: k } = fixture;
    const meetings = await this.historyOf(
      [
        { homeTeamId: h, awayTeamId: a },
        { homeTeamId: a, awayTeamId: h },
      ],
      k,
      limit,
    );
    return buildHeadToHead(h, a, meetings, k, limit);
  }

  private async historyOf(
    teamConditions: { homeTeamId?: number; awayTeamId?: number }[],
    before: Date,
    limit: number,
  ): Promise<HistoryMatch[]> {
    const base = {
      statusShort: In([...FINISHED_STATUSES]),
      kickoffAt: LessThan(before),
    };
    const rows = await this.fixtures.find({
      where: teamConditions.map((c) => ({ ...base, ...c })),
      relations: { competition: true, homeTeam: true, awayTeam: true },
      order: { kickoffAt: 'DESC', id: 'DESC' },
      // De más por si alguno no trae marcador.
      take: limit * 2,
    });
    return rows.map((f) => ({
      fixtureId: f.id,
      kickoffAt: f.kickoffAt,
      statusShort: f.statusShort,
      competition: {
        id: f.competition.apiFootballId,
        name: f.competition.name,
      },
      home: { id: f.homeTeam.id, name: f.homeTeam.name },
      away: { id: f.awayTeam.id, name: f.awayTeam.name },
      homeGoals: f.homeGoals,
      awayGoals: f.awayGoals,
      penaltyHome: f.penaltyHome,
      penaltyAway: f.penaltyAway,
    }));
  }

  /** Estadísticas del equipo en sus últimos partidos de la liga con datos. */
  private leagueStatsOf(teamId: number, competitionId: number, before: Date) {
    return this.teamStats
      .createQueryBuilder('s')
      .innerJoin('s.fixture', 'f')
      .where('s.teamId = :teamId', { teamId })
      .andWhere('f.competitionId = :competitionId', { competitionId })
      .andWhere('f.statusShort IN (:...statuses)', {
        statuses: [...FINISHED_STATUSES],
      })
      .andWhere('f.kickoffAt < :before', { before })
      .orderBy('f.kickoffAt', 'DESC')
      .limit(STATS_LENGTH)
      .getMany();
  }
}
