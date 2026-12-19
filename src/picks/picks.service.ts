import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, Repository } from 'typeorm';
import { resolveMarket } from '../board/board.mappers';
import { Fixture } from '../football/entities/fixture.entity';
import { isFinished, isNotStarted } from '../football/fixture-status';
import { SUPPORTED_LEAGUE_IDS } from '../football/leagues.catalog';
import { fixtureHeader, loadSeasonPhases } from '../journal/fixture-header';
import { favorite, outcomeFromScore } from '../journal/journal-metrics';
import { JournalMarketsService } from '../journal/journal-markets.service';
import { MIN_MARKET_CASES, lowSampleWarning } from '../journal/market-summary';
import { OddsSnapshot } from '../odds/entities/odds-snapshot.entity';
import { OddsService } from '../odds/odds.service';
import type { ModelPredictionError } from '../predictions/model-service.types';
import { PreMatchPrediction } from '../predictions/entities/pre-match-prediction.entity';
import { latestPreMatchCaptures } from '../predictions/pre-match-captures';
import { marketsForFilter } from '../predictions/markets/market-catalog';
import {
  PredictionsService,
  type StoredPrediction,
} from '../predictions/predictions.service';
import { PicksQuery } from './dto/picks.query';
import { picksDay } from './picks-day';
import type {
  PickFixture,
  PickHistory,
  PickMatchResult,
  PicksResponse,
} from './picks.types';

export const DISAGREEMENT_NOTE =
  'Diferencia entre el modelo y el mercado de apuestas (modelo − mercado). Indica desacuerdo entre los dos, no una oportunidad de apuesta.';

@Injectable()
export class PicksService {
  constructor(
    private readonly predictions: PredictionsService,
    private readonly journalMarkets: JournalMarketsService,
    private readonly odds: OddsService,
    private readonly dataSource: DataSource,
    @InjectRepository(Fixture)
    private readonly fixtures: Repository<Fixture>,
    @InjectRepository(PreMatchPrediction)
    private readonly preMatch: Repository<PreMatchPrediction>,
  ) {}

  /** Pronósticos del día (hora de México) en las seis ligas. */
  async get(q: PicksQuery, now = new Date()): Promise<PicksResponse> {
    const day = picksDay(q.date, now);
    const leagues = q.league ? [q.league] : [...SUPPORTED_LEAGUE_IDS];
    const markets = marketsForFilter(q.market);
    const captured = markets.filter((m) => m !== 'match_result');
    const withMatchResult = markets.includes('match_result');

    const fixtures = await this.fixtures
      .createQueryBuilder('f')
      .innerJoinAndSelect('f.competition', 'c')
      .innerJoinAndSelect('f.season', 's')
      .innerJoinAndSelect('f.homeTeam', 'home')
      .innerJoinAndSelect('f.awayTeam', 'away')
      .where('c.apiFootballId IN (:...leagues)', { leagues })
      .andWhere('f.kickoffAt >= :start AND f.kickoffAt < :end', {
        start: day.start,
        end: day.end,
      })
      .orderBy('f.kickoffAt', 'ASC')
      .addOrderBy('f.id', 'ASC')
      .getMany();

    // Partidos sin empezar: predicción vigente (y, de paso, su captura de mercados).
    const upcoming = fixtures.filter(
      (f) => isNotStarted(f.statusShort) && f.kickoffAt > now,
    );
    const result = await this.predictions.getForFixtures(upcoming);
    const current = new Map<number, StoredPrediction>(
      result.available ? result.predictions : [],
    );
    const errors = result.available
      ? result.errors
      : new Map<number, ModelPredictionError>();

    const [views, preMatch, snapshots, summary, phases] = await Promise.all([
      this.journalMarkets.marketViewsFor(fixtures, captured, false),
      withMatchResult && fixtures.length
        ? this.preMatch.find({
            where: { fixtureId: In(fixtures.map((f) => f.id)) },
          })
        : Promise.resolve([] as PreMatchPrediction[]),
      withMatchResult
        ? this.odds.latestBefore(fixtures)
        : Promise.resolve(new Map<number, OddsSnapshot>()),
      this.journalMarkets.summary({ league: q.league, market: q.market }),
      loadSeasonPhases(
        this.dataSource.manager,
        fixtures.map((f) => f.seasonId),
      ),
    ]);
    const history = new Map<string, PickHistory>(
      summary.items.map((i) => [
        `${i.league.id}|${i.market}|${i.line}`,
        {
          predictions: i.predictions,
          favoriteAccuracy: i.favoriteAccuracy,
          lowSample: i.lowSample,
          warning: i.warning,
        },
      ]),
    );
    const historyOf = (league: number, market: string, line: string) =>
      history.get(`${league}|${market}|${line}`) ?? {
        predictions: 0,
        favoriteAccuracy: null,
        lowSample: true,
        warning: lowSampleWarning(0),
      };

    const items: PickFixture[] = fixtures.map((f) => {
      const league = f.competition.apiFootballId;
      const header = fixtureHeader(f, phases);
      const marketViews = (views.get(f.id) ?? []).map((v) => ({
        ...v,
        history: historyOf(league, v.market, v.line),
      }));

      let matchResult: PickMatchResult | null = null;
      if (withMatchResult) {
        const live = current.get(f.id);
        // De la bitácora 1X2, la última captura antes del inicio.
        const prev = latestPreMatchCaptures(
          preMatch
            .filter((p) => p.fixtureId === f.id)
            .map((p) => ({
              p,
              fixtureId: p.fixtureId,
              computedAt: p.computedAt,
              kickoffAt: f.kickoffAt,
            })),
        )[0]?.p;
        const source = live
          ? { p: live.prediction, at: live.computedAt }
          : prev
            ? { p: prev.response, at: prev.computedAt }
            : null;
        if (source) {
          const dc = source.p.dixon_coles;
          const model = { home: dc.home, draw: dc.draw, away: dc.away };
          const snap = snapshots.get(f.id) ?? null;
          const m = snap ? resolveMarket(true, null, snap) : null;
          const outcome = isFinished(f.statusShort)
            ? outcomeFromScore(f.fulltimeHome, f.fulltimeAway)
            : null;
          const fav = favorite(model);
          matchResult = {
            model,
            modelVersion: source.p.model_version,
            computedAt: source.at.toISOString(),
            favoriteSide: fav,
            bettingMarket: m ? { ...m.probabilities, source: m.source } : null,
            disagreement: m
              ? {
                  home: model.home - m.probabilities.home,
                  draw: model.draw - m.probabilities.draw,
                  away: model.away - m.probabilities.away,
                }
              : null,
            disagreementNote: DISAGREEMENT_NOTE,
            actual: outcome,
            favoriteHit: outcome ? outcome === fav : null,
            history: historyOf(league, 'match_result', ''),
          };
        }
      }

      const error = errors.get(f.id);
      const unavailableReason = marketViews.length
        ? null
        : error
          ? `El modelo no tiene predicción para este partido: ${error.message}`
          : !isNotStarted(f.statusShort) || f.kickoffAt <= now
            ? 'No hay mercados guardados antes del inicio de este partido (la bitácora de mercados se guarda desde la versión 3 del servicio de modelos).'
            : !result.available
              ? `Servicio de modelos no disponible: ${result.reason}`
              : captured.length
                ? 'El modelo no devolvió mercados para este partido.'
                : null;

      return {
        ...header,
        matchResult,
        markets: marketViews,
        unavailableReason,
      };
    });

    return {
      date: day.date,
      timeZone: day.timeZone,
      range: { from: day.start.toISOString(), to: day.end.toISOString() },
      filters: { league: q.league ?? null, market: q.market ?? null },
      modelService: {
        available: result.available,
        reason: result.available ? null : result.reason,
      },
      minCases: MIN_MARKET_CASES,
      fixtures: items,
    };
  }
}
