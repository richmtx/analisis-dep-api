import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { resolveMarket, scoreOf, toCompetitor } from '../board/board.mappers';
import { translateRound } from '../board/round.util';
import { describeStatus } from '../football/fixture-status';
import { SUPPORTED_LEAGUES } from '../football/leagues.catalog';
import { roundPhase, seasonLabel } from '../football/season-label';
import { OddsSnapshot } from '../odds/entities/odds-snapshot.entity';
import { PreMatchPrediction } from '../predictions/entities/pre-match-prediction.entity';
import { JournalQuery } from './dto/journal.query';
import { selectGroup } from './journal-groups';
import {
  comparisonSnapshot,
  matchMetrics,
  metricsGroup,
  outcomeFromScore,
  summarize,
} from './journal-metrics';
import { latestPreMatchCaptures } from '../predictions/pre-match-captures';
import { JournalEntry, JournalPage } from './journal.types';

@Injectable()
export class JournalService {
  constructor(
    @InjectRepository(PreMatchPrediction)
    private readonly preMatch: Repository<PreMatchPrediction>,
    @InjectRepository(OddsSnapshot)
    private readonly snapshots: Repository<OddsSnapshot>,
  ) {}

  /**
   * Bitácora de pronósticos previos. Solo usa pre_match_predictions: de cada
   * partido, la última captura antes del inicio (nunca una hecha en el inicio
   * o después).
   * El resumen cubre todos los filtrados, no solo la página.
   */
  async list(q: JournalQuery): Promise<JournalPage> {
    const entries = await this.entries({ league: q.league, season: q.season });
    const summary = summarize(
      entries.map((e) => ({
        model: e.model,
        market: e.market,
        outcome: e.result,
        group: e.metricsGroup,
      })),
    );
    const selected = selectGroup(entries, q.group);
    const total = selected.length;
    const start = (q.page - 1) * q.pageSize;
    return {
      filters: {
        league: q.league ?? null,
        season: q.season ?? null,
        group: q.group ?? null,
      },
      summary,
      page: q.page,
      pageSize: q.pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / q.pageSize)),
      items: selected.slice(start, start + q.pageSize),
    };
  }

  /**
   * Todas las entradas de la bitácora (sin paginar) con su mercado de
   * comparación y resultado. También la usa /api/performance.
   */
  async entries(filter: {
    league?: number;
    season?: number;
  }): Promise<JournalEntry[]> {
    const q = filter;
    const qb = this.preMatch
      .createQueryBuilder('p')
      .innerJoinAndSelect('p.fixture', 'f')
      .innerJoinAndSelect('f.competition', 'c')
      .innerJoinAndSelect('f.season', 's')
      .innerJoinAndSelect('f.homeTeam', 'home')
      .innerJoinAndSelect('f.awayTeam', 'away')
      .where('p.computedAt < f.kickoffAt');
    if (q.league)
      qb.andWhere('c.apiFootballId = :league', { league: q.league });
    if (q.season) qb.andWhere('s.year = :season', { season: q.season });
    const rows = await qb.getMany();

    const forecasts = latestPreMatchCaptures(
      rows.map((p) => ({
        p,
        fixtureId: p.fixtureId,
        computedAt: p.computedAt,
        kickoffAt: p.fixture.kickoffAt,
      })),
    ).map((r) => r.p);

    const [phases, snapshots] = await Promise.all([
      this.phasesBySeason(forecasts),
      this.snapshotsByFixture(forecasts),
    ]);
    return forecasts.map((p) =>
      this.toEntry(p, phases, snapshots.get(p.fixtureId) ?? []),
    );
  }

  private toEntry(
    p: PreMatchPrediction,
    phases: Map<number, string[]>,
    snapshots: OddsSnapshot[],
  ): JournalEntry {
    const f = p.fixture;
    const leagueId = f.competition.apiFootballId;
    const dc = p.response.dixon_coles;
    const model = { home: dc.home, draw: dc.draw, away: dc.away };
    // La última captura de cuotas antes del inicio, aunque sea posterior al
    // pronóstico; nunca una del inicio o después.
    const snap = comparisonSnapshot(snapshots, f.kickoffAt);
    const m = snap ? resolveMarket(true, null, snap) : null;
    const market =
      m && snap
        ? {
            ...m.probabilities,
            source: m.source,
            snapshotId: snap.id,
            capturedAfterForecast:
              snap.capturedAt.getTime() > p.computedAt.getTime(),
          }
        : null;

    const outcome = outcomeFromScore(f.fulltimeHome, f.fulltimeAway);
    const group = metricsGroup(f.statusShort, outcome);
    const result = group === 'finished' ? outcome : null;
    const score = scoreOf(f);

    return {
      fixtureId: String(f.id),
      kickoffAt: f.kickoffAt.toISOString(),
      league: {
        id: leagueId,
        name:
          SUPPORTED_LEAGUES.find((l) => l.apiFootballId === leagueId)?.name ??
          f.competition.name,
      },
      season: {
        year: f.season.year,
        label: seasonLabel(leagueId, f.season.year, phases.get(f.seasonId)),
      },
      round: translateRound(f.round),
      home: toCompetitor(f.homeTeam),
      away: toCompetitor(f.awayTeam),
      status: describeStatus(f.statusShort),
      score: score
        ? { home: score.home, away: score.away, fulltime: score.fulltime }
        : null,
      forecastAt: p.computedAt.toISOString(),
      marketCapturedAt: snap ? snap.capturedAt.toISOString() : null,
      forecastSnapshotId: p.oddsSnapshotId,
      modelVersion: p.modelVersion,
      model,
      market,
      result,
      metricsGroup: group,
      metrics:
        result !== null
          ? {
              model: matchMetrics(model, result),
              market: market ? matchMetrics(market, result) : null,
            }
          : null,
    };
  }

  /**
   * Capturas de cada partido hechas antes de su inicio (el filtro se repite en
   * comparisonSnapshot).
   */
  private async snapshotsByFixture(
    forecasts: PreMatchPrediction[],
  ): Promise<Map<number, OddsSnapshot[]>> {
    const out = new Map<number, OddsSnapshot[]>();
    const ids = forecasts.map((p) => p.fixtureId);
    if (!ids.length) return out;
    const rows = await this.snapshots
      .createQueryBuilder('o')
      .innerJoin('o.fixture', 'f')
      .where({ fixtureId: In(ids) })
      .andWhere('o.capturedAt < f.kickoffAt')
      .getMany();
    for (const s of rows) {
      if (s.fixtureId === null) continue; // no pasa: se filtró por fixtureId
      out.set(s.fixtureId, [...(out.get(s.fixtureId) ?? []), s]);
    }
    return out;
  }

  /** Fases de las rondas por temporada, para la etiqueta de Liga MX. */
  private async phasesBySeason(
    forecasts: PreMatchPrediction[],
  ): Promise<Map<number, string[]>> {
    const ids = [...new Set(forecasts.map((p) => p.fixture.seasonId))];
    const out = new Map<number, string[]>();
    if (!ids.length) return out;
    const rows = await this.preMatch.manager
      .createQueryBuilder()
      .select('f.season_id', 'seasonId')
      .addSelect('f.round', 'round')
      .distinct(true)
      .from('fixtures', 'f')
      .where('f.season_id IN (:...ids)', { ids })
      .getRawMany<{ seasonId: number; round: string }>();
    for (const r of rows) {
      const id = Number(r.seasonId);
      out.set(id, [...(out.get(id) ?? []), roundPhase(r.round)]);
    }
    return out;
  }
}
