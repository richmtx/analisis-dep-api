import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, Repository } from 'typeorm';
import { FixtureTeamStats } from '../enrichment/entities/fixture-team-stats.entity';
import { Fixture } from '../football/entities/fixture.entity';
import { FINISHED_STATUSES } from '../football/fixture-status';
import { PreMatchMarketPrediction } from '../predictions/entities/pre-match-market-prediction.entity';
import { PreMatchPrediction } from '../predictions/entities/pre-match-prediction.entity';
import { marketsForFilter } from '../predictions/markets/market-catalog';
import { latestPreMatchSql } from '../predictions/pre-match-captures';
import {
  type MatchFacts,
  buildMatchFacts,
} from '../predictions/markets/market-grading';
import {
  JournalMarketsQuery,
  JournalMarketsSummaryQuery,
} from './dto/journal-markets.query';
import { fixtureHeader, loadSeasonPhases } from './fixture-header';
import { selectGroup } from './journal-groups';
import { favorite, metricsGroup, outcomeFromScore } from './journal-metrics';
import {
  JournalMarketsPage,
  JournalMarketsSummary,
  MarketJournalItem,
} from './journal-markets.types';
import {
  type GradedSide,
  MIN_MARKET_CASES,
  compareSummaryItems,
  emptySummaryItem,
  matchResultSides,
  summarizeMarkets,
} from './market-summary';
import {
  type CaptureRow,
  type MarketView,
  buildMarketViews,
} from './market-view';

export const SUMMARY_DEFINITIONS = {
  predictions:
    'Partidos calificados de ese mercado y línea (cuenta la última predicción antes del inicio).',
  favoriteAccuracy:
    'Porcentaje de esos partidos en los que se cumplió el lado más probable del modelo.',
  logLoss:
    'Promedio por lado del log loss binario −[y·ln p + (1−y)·ln(1−p)]. Menor es mejor.',
  brier: 'Promedio por lado de (p − y)². Menor es mejor.',
  calibration:
    'Todas las probabilidades (cada lado de cada partido) en rangos de 10 %: probabilidad media predicha contra frecuencia con la que ocurrió.',
  matchResult:
    'El resultado del partido (local, empate o visitante) sale de la bitácora de pronósticos: la última predicción del modelo antes del inicio, con las mismas métricas por lado. Su log loss y Brier se calculan por lado, así que no coinciden con los de la bitácora de pronósticos, que considera los tres resultados juntos.',
  lowSample: `Con menos de ${MIN_MARKET_CASES} predicciones calificadas el resultado aún no dice mucho.`,
};

type Num = number | string | null;

/** Lee la bitácora de mercados para /api/journal/markets y /summary (y /api/picks). */
@Injectable()
export class JournalMarketsService {
  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(Fixture)
    private readonly fixtures: Repository<Fixture>,
    @InjectRepository(PreMatchMarketPrediction)
    private readonly captures: Repository<PreMatchMarketPrediction>,
    @InjectRepository(PreMatchPrediction)
    private readonly preMatch: Repository<PreMatchPrediction>,
    @InjectRepository(FixtureTeamStats)
    private readonly teamStats: Repository<FixtureTeamStats>,
  ) {}

  /**
   * Partidos con mercados en la bitácora, cada uno con todos sus mercados.
   * Solo aparecen partidos con capturas de mercados (empezó a guardarse con la
   * versión 3 del servicio); el 1X2 previo va como un mercado más
   * (match_result) cuando existe. Con ?market=match_result, los partidos de la
   * bitácora del 1X2.
   */
  async list(q: JournalMarketsQuery): Promise<JournalMarketsPage> {
    const markets = marketsForFilter(q.market);
    const captured = markets.filter((m) => m !== 'match_result');
    const withMatchResult = markets.includes('match_result');

    const ids = captured.length
      ? await this.capturedFixtureIds(captured, q)
      : await this.preMatchFixtureIds(q);
    const fixtures = ids.length
      ? await this.fixtures.find({
          where: { id: In(ids) },
          relations: {
            competition: true,
            season: true,
            homeTeam: true,
            awayTeam: true,
          },
        })
      : [];
    const entries = fixtures.map((f) => ({
      f,
      fixtureId: String(f.id),
      kickoffAt: f.kickoffAt.toISOString(),
      status: { code: f.statusShort },
      metricsGroup: metricsGroup(
        f.statusShort,
        outcomeFromScore(f.fulltimeHome, f.fulltimeAway),
      ),
    }));
    const selected = selectGroup(entries, q.group);
    const start = (q.page - 1) * q.pageSize;
    const page = selected.slice(start, start + q.pageSize).map((e) => e.f);

    const views = await this.marketViewsFor(page, captured, withMatchResult);
    const phases = await loadSeasonPhases(
      this.dataSource.manager,
      page.map((f) => f.seasonId),
    );
    const items: MarketJournalItem[] = page.map((f) => {
      const markets = views.get(f.id) ?? [];
      return {
        ...fixtureHeader(f, phases),
        group:
          metricsGroup(
            f.statusShort,
            outcomeFromScore(f.fulltimeHome, f.fulltimeAway),
          ) === 'pending'
            ? 'upcoming'
            : 'finished',
        counts: {
          markets: markets.length,
          graded: markets.filter((m) => m.status === 'graded').length,
          pending: markets.filter((m) => m.status === 'pending').length,
          favoriteHits: markets.filter((m) => m.favoriteHit === true).length,
        },
        markets,
      };
    });
    return {
      filters: {
        league: q.league ?? null,
        season: q.season ?? null,
        market: q.market ?? null,
        group: q.group ?? null,
      },
      page: q.page,
      pageSize: q.pageSize,
      total: selected.length,
      totalPages: Math.max(1, Math.ceil(selected.length / q.pageSize)),
      items,
    };
  }

  /**
   * Mercados de cada partido (la última captura de cada mercado y línea antes
   * del inicio), con su calificación. Por id interno del partido.
   */
  async marketViewsFor(
    fixtures: Fixture[],
    markets: string[],
    withMatchResult: boolean,
  ): Promise<Map<number, MarketView[]>> {
    const out = new Map<number, MarketView[]>();
    if (!fixtures.length) return out;
    const ids = fixtures.map((f) => f.id);
    const [rows, preMatch, stats] = await Promise.all([
      markets.length
        ? this.captures.find({
            where: { fixtureId: In(ids), market: In(markets) },
          })
        : Promise.resolve([] as PreMatchMarketPrediction[]),
      withMatchResult
        ? this.preMatch.find({ where: { fixtureId: In(ids) } })
        : Promise.resolve([] as PreMatchPrediction[]),
      this.teamStats.find({ where: { fixtureId: In(ids) } }),
    ]);
    for (const f of fixtures) {
      const facts: MatchFacts = buildMatchFacts({
        ...f,
        homeStats: stats.find(
          (s) => s.fixtureId === f.id && s.teamId === f.homeTeamId,
        ),
        awayStats: stats.find(
          (s) => s.fixtureId === f.id && s.teamId === f.awayTeamId,
        ),
      });
      const mine: CaptureRow[] = rows.filter((r) => r.fixtureId === f.id);
      // Todas las capturas 1X2 antes del inicio; buildMarketViews califica la
      // última y cuenta las anteriores en earlierCaptures, como los demás.
      for (const p of preMatch) {
        if (
          p.fixtureId === f.id &&
          p.computedAt.getTime() < f.kickoffAt.getTime()
        ) {
          mine.push(...matchResultRows(p));
        }
      }
      out.set(f.id, buildMarketViews(mine, f.kickoffAt, facts));
    }
    return out;
  }

  /** Resumen por liga, mercado y línea, con calibración. */
  async summary(q: JournalMarketsSummaryQuery): Promise<JournalMarketsSummary> {
    const markets = marketsForFilter(q.market);
    const captured = markets.filter((m) => m !== 'match_result');
    const sides: GradedSide[] = [];
    const pending = new Map<string, number>();

    if (captured.length) {
      const { where, params } = this.filters(q);
      const rows = await this.dataSource.query<
        {
          league: Num;
          market: string;
          line: string;
          fixtureId: Num;
          probability: Num;
          isFavorite: Num;
          hit: Num;
          logLoss: Num;
          brier: Num;
        }[]
      >(
        `SELECT c.api_football_id AS league, m.market, m.line, m.fixture_id AS fixtureId,
                m.probability, m.is_favorite AS isFavorite, m.hit, m.log_loss AS logLoss, m.brier
         FROM pre_match_market_predictions m
         JOIN fixtures f ON f.id = m.fixture_id
         JOIN competitions c ON c.id = f.competition_id
         JOIN seasons s ON s.id = f.season_id
         WHERE m.counted = 1 AND m.graded_at IS NOT NULL AND m.market IN (?) ${where}`,
        [captured, ...params],
      );
      for (const r of rows) {
        sides.push({
          league: Number(r.league),
          market: r.market,
          line: r.line,
          fixtureId: Number(r.fixtureId),
          probability: Number(r.probability),
          isFavorite: Number(r.isFavorite) === 1,
          hit: Number(r.hit) === 1,
          logLoss: Number(r.logLoss),
          brier: Number(r.brier),
        });
      }
      const waiting = await this.dataSource.query<
        { league: Num; market: string; line: string; n: Num }[]
      >(
        `SELECT c.api_football_id AS league, m.market, m.line, COUNT(DISTINCT m.fixture_id) AS n
         FROM pre_match_market_predictions m
         JOIN fixtures f ON f.id = m.fixture_id
         JOIN competitions c ON c.id = f.competition_id
         JOIN seasons s ON s.id = f.season_id
         WHERE m.counted = 1 AND m.graded_at IS NULL AND m.market IN (?) ${where}
         GROUP BY c.api_football_id, m.market, m.line`,
        [captured, ...params],
      );
      for (const w of waiting) {
        pending.set(`${Number(w.league)}|${w.market}|${w.line}`, Number(w.n));
      }
    }
    if (markets.includes('match_result')) {
      sides.push(...(await this.matchResultSides(q)));
    }

    const items = summarizeMarkets(sides).map((i) => ({
      ...i,
      awaitingGrading: pending.get(`${i.league.id}|${i.market}|${i.line}`) ?? 0,
    }));
    // Mercados con partidos terminados que todavía no se pueden calificar.
    for (const [k, n] of pending) {
      const [league, market, line] = k.split('|');
      if (
        items.some(
          (i) =>
            i.league.id === Number(league) &&
            i.market === market &&
            i.line === line,
        )
      )
        continue;
      items.push({
        ...emptySummaryItem(Number(league), market, line),
        awaitingGrading: n,
      });
    }
    return {
      filters: {
        league: q.league ?? null,
        season: q.season ?? null,
        market: q.market ?? null,
      },
      minCases: MIN_MARKET_CASES,
      definitions: SUMMARY_DEFINITIONS,
      items: items.sort(compareSummaryItems),
    };
  }

  private filters(q: JournalMarketsSummaryQuery) {
    let where = '';
    const params: number[] = [];
    if (q.league) {
      where += ' AND c.api_football_id = ?';
      params.push(q.league);
    }
    if (q.season) {
      where += ' AND s.year = ?';
      params.push(q.season);
    }
    return { where, params };
  }

  private async capturedFixtureIds(
    markets: string[],
    q: JournalMarketsSummaryQuery,
  ): Promise<number[]> {
    const { where, params } = this.filters(q);
    const rows = await this.dataSource.query<{ id: Num }[]>(
      `SELECT DISTINCT m.fixture_id AS id
       FROM pre_match_market_predictions m
       JOIN fixtures f ON f.id = m.fixture_id
       JOIN competitions c ON c.id = f.competition_id
       JOIN seasons s ON s.id = f.season_id
       WHERE m.market IN (?) AND m.captured_at < f.kickoff_at ${where}`,
      [markets, ...params],
    );
    return rows.map((r) => Number(r.id));
  }

  private async preMatchFixtureIds(
    q: JournalMarketsSummaryQuery,
  ): Promise<number[]> {
    const { where, params } = this.filters(q);
    const rows = await this.dataSource.query<{ id: Num }[]>(
      `SELECT DISTINCT p.fixture_id AS id
       FROM pre_match_predictions p
       JOIN fixtures f ON f.id = p.fixture_id
       JOIN competitions c ON c.id = f.competition_id
       JOIN seasons s ON s.id = f.season_id
       WHERE p.computed_at < f.kickoff_at ${where}`,
      params,
    );
    return rows.map((r) => Number(r.id));
  }

  /**
   * El 1X2 previo de los partidos terminados (la última captura antes del
   * inicio), como lados calificados.
   */
  private async matchResultSides(
    q: JournalMarketsSummaryQuery,
  ): Promise<GradedSide[]> {
    const { where, params } = this.filters(q);
    const rows = await this.dataSource.query<
      {
        league: Num;
        fixtureId: Num;
        statusShort: string;
        ftHome: Num;
        ftAway: Num;
        home: Num;
        draw: Num;
        away: Num;
      }[]
    >(
      `SELECT c.api_football_id AS league, f.id AS fixtureId, f.status_short AS statusShort,
              f.fulltime_home AS ftHome, f.fulltime_away AS ftAway,
              JSON_EXTRACT(p.response, '$.dixon_coles.home') AS home,
              JSON_EXTRACT(p.response, '$.dixon_coles.draw') AS draw,
              JSON_EXTRACT(p.response, '$.dixon_coles.away') AS away
       FROM pre_match_predictions p
       JOIN fixtures f ON f.id = p.fixture_id
       JOIN competitions c ON c.id = f.competition_id
       JOIN seasons s ON s.id = f.season_id
       WHERE ${latestPreMatchSql('p', 'f')} AND f.status_short IN (?) ${where}`,
      [[...FINISHED_STATUSES], ...params],
    );
    const out: GradedSide[] = [];
    for (const r of rows) {
      const outcome = outcomeFromScore(
        r.ftHome === null ? null : Number(r.ftHome),
        r.ftAway === null ? null : Number(r.ftAway),
      );
      if (!outcome) continue;
      out.push(
        ...matchResultSides(
          Number(r.league),
          Number(r.fixtureId),
          { home: Number(r.home), draw: Number(r.draw), away: Number(r.away) },
          outcome,
        ),
      );
    }
    return out;
  }
}

/** El 1X2 de un pronóstico previo como filas de captura (sin calificación guardada). */
export function matchResultRows(p: PreMatchPrediction): CaptureRow[] {
  const dc = p.response.dixon_coles;
  const probs = { home: dc.home, draw: dc.draw, away: dc.away };
  const fav = favorite(probs);
  return (['home', 'draw', 'away'] as const).map((side) => ({
    market: 'match_result',
    line: '',
    side,
    probability: probs[side],
    expected: null,
    modelVersion: p.modelVersion,
    isFavorite: side === fav,
    capturedAt: p.computedAt,
    actual: null,
    hit: null,
    logLoss: null,
    brier: null,
    gradedAt: null,
  }));
}
