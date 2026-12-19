import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { FixtureEvent } from '../enrichment/entities/fixture-event.entity';
import { FixtureLineup } from '../enrichment/entities/fixture-lineup.entity';
import { FixtureTeamStats } from '../enrichment/entities/fixture-team-stats.entity';
import { Fixture } from '../football/entities/fixture.entity';
import { FINISHED_STATUSES, describeStatus } from '../football/fixture-status';
import { OddsSnapshot } from '../odds/entities/odds-snapshot.entity';
import { PreMatchPrediction } from '../predictions/entities/pre-match-prediction.entity';
import { latestPreMatchCaptures } from '../predictions/pre-match-captures';
import { PredictionsService } from '../predictions/predictions.service';
import { StandingsService } from '../standings/standings.service';
import { matchDataStatus } from '../sync/live-rules';
import { AnalysisService } from './analysis.service';
import { resolveMarket } from './board.mappers';
import {
  FullAnalysis,
  LineupView,
  MarketHistoryPoint,
  MatchDetails,
  MatchTeamStatsView,
  TeamComparedStats,
} from './full-analysis.types';
import {
  TeamMatchStats,
  averageTeamStats,
  selectDixonColesMarkets,
  toEventView,
} from './full-analysis.util';

/** Enfrentamientos en /full (en /analysis son 5). */
const H2H_LENGTH = 10;
const LAST_N = 5;

@Injectable()
export class FullAnalysisService {
  constructor(
    private readonly analysis: AnalysisService,
    private readonly predictions: PredictionsService,
    private readonly standings: StandingsService,
    private readonly dataSource: DataSource,
    @InjectRepository(Fixture)
    private readonly fixtures: Repository<Fixture>,
    @InjectRepository(PreMatchPrediction)
    private readonly preMatch: Repository<PreMatchPrediction>,
    @InjectRepository(OddsSnapshot)
    private readonly snapshots: Repository<OddsSnapshot>,
    @InjectRepository(FixtureTeamStats)
    private readonly teamStats: Repository<FixtureTeamStats>,
    @InjectRepository(FixtureLineup)
    private readonly lineups: Repository<FixtureLineup>,
    @InjectRepository(FixtureEvent)
    private readonly events: Repository<FixtureEvent>,
  ) {}

  /** Análisis completo. Mismos errores que /analysis (404, 503 sin servicio de modelos). */
  async getFull(id: number): Promise<FullAnalysis> {
    const base = await this.analysis.getAnalysis(id);
    const fixture = await this.fixtures.findOne({
      where: { id },
      relations: { season: true, homeTeam: true, awayTeam: true },
    });
    if (!fixture)
      throw new NotFoundException(`No existe el partido con id ${id}.`);

    const [
      headToHead,
      preMatch,
      predictions,
      standings,
      homeStats,
      awayStats,
      marketHistory,
      match,
    ] = await Promise.all([
      this.analysis.headToHeadFor(fixture, H2H_LENGTH),
      this.preMatchFor(fixture),
      this.predictions.getForFixtures([fixture]),
      this.standings.forFixture(fixture),
      this.comparedStats(fixture, fixture.homeTeamId),
      this.comparedStats(fixture, fixture.awayTeamId),
      this.marketHistory(fixture),
      this.matchDetails(fixture),
    ]);

    const stored = predictions.available
      ? predictions.predictions.get(fixture.id)
      : undefined;
    return {
      ...base,
      headToHead,
      dixonColesMarkets: selectDixonColesMarkets(
        preMatch
          ? { response: preMatch.response, computedAt: preMatch.computedAt }
          : null,
        stored
          ? { response: stored.prediction, computedAt: stored.computedAt }
          : null,
        fixture.kickoffAt,
      ),
      standings,
      standingsUnavailableReason: standings
        ? null
        : fixture.season.isCurrent
          ? 'La tabla de posiciones de esta temporada aún no se ha descargado (se descarga con la sincronización de partidos).'
          : 'Solo se guarda la tabla de posiciones de la temporada actual.',
      teamStats: { home: homeStats, away: awayStats },
      marketHistory,
      match,
    };
  }

  /** Promedios del equipo en la liga y temporada del partido, antes de su inicio. */
  private async comparedStats(
    f: Fixture,
    teamId: number,
  ): Promise<TeamComparedStats> {
    const rows = await this.dataSource.query<Record<string, unknown>[]>(
      `SELECT f.home_team_id AS homeId, f.home_goals AS homeGoals, f.away_goals AS awayGoals,
              st.shots_total AS shots, st.shots_on_goal AS shotsOnGoal, st.possession,
              st.corners, st.fouls, st.yellow_cards AS yellowCards, st.red_cards AS redCards,
              st.expected_goals AS expectedGoals
       FROM fixtures f
       LEFT JOIN fixture_team_stats st ON st.fixture_id = f.id AND st.team_id = ?
       WHERE f.competition_id = ? AND f.season_id = ?
         AND ? IN (f.home_team_id, f.away_team_id)
         AND f.status_short IN (?) AND f.kickoff_at < ?
       ORDER BY f.kickoff_at DESC, f.id DESC`,
      [
        teamId,
        f.competitionId,
        f.seasonId,
        teamId,
        [...FINISHED_STATUSES],
        f.kickoffAt,
      ],
    );
    const num = (v: unknown) =>
      v === null || v === undefined ? null : Number(v);
    const matches: TeamMatchStats[] = rows.map((r) => {
      const isHome = Number(r.homeId) === teamId;
      return {
        goalsFor: num(isHome ? r.homeGoals : r.awayGoals),
        goalsAgainst: num(isHome ? r.awayGoals : r.homeGoals),
        shots: num(r.shots),
        shotsOnGoal: num(r.shotsOnGoal),
        possession: num(r.possession),
        corners: num(r.corners),
        fouls: num(r.fouls),
        yellowCards: num(r.yellowCards),
        redCards: num(r.redCards),
        expectedGoals: num(r.expectedGoals),
      };
    });
    return {
      last5: averageTeamStats(matches.slice(0, LAST_N)),
      season: averageTeamStats(matches),
    };
  }

  /**
   * Pronóstico previo a mostrar: la última captura 1X2 antes del inicio. Si
   * ninguna quedó antes (el inicio se adelantó), la más reciente, que se marca
   * con afterKickoff como antes.
   */
  private async preMatchFor(f: Fixture): Promise<PreMatchPrediction | null> {
    const all = await this.preMatch.find({ where: { fixtureId: f.id } });
    const rows = all.map((p) => ({
      p,
      fixtureId: p.fixtureId,
      computedAt: p.computedAt,
      kickoffAt: f.kickoffAt,
    }));
    const [before] = latestPreMatchCaptures(rows);
    if (before) return before.p;
    return (
      all.reduce<PreMatchPrediction | null>(
        (best, p) =>
          !best || p.computedAt.getTime() > best.computedAt.getTime()
            ? p
            : best,
        null,
      ) ?? null
    );
  }

  /** Capturas de cuotas hechas antes del inicio, en orden cronológico. */
  private async marketHistory(f: Fixture): Promise<MarketHistoryPoint[]> {
    const snaps = await this.snapshots.find({
      where: { fixtureId: f.id },
      order: { capturedAt: 'ASC', id: 'ASC' },
    });
    return snaps
      .filter((s) => s.capturedAt.getTime() < f.kickoffAt.getTime())
      .map((s) => ({
        capturedAt: s.capturedAt.toISOString(),
        source: resolveMarket(true, null, s)!.source,
        probabilities: { home: s.homeProb, draw: s.drawProb, away: s.awayProb },
        odds: { home: s.homeOdds, draw: s.drawOdds, away: s.awayOdds },
      }));
  }

  /**
   * Estadísticas, alineaciones y eventos, con su estado (definitivo, parcial o
   * previo al partido). null solo si el partido se aplazó o canceló.
   */
  private async matchDetails(f: Fixture): Promise<MatchDetails | null> {
    const state = describeStatus(f.statusShort).state;
    if (state === 'postponed' || state === 'cancelled') return null;
    const [stats, lineups, events] = await Promise.all([
      this.teamStats.findBy({ fixtureId: f.id }),
      this.lineups.find({
        where: { fixtureId: f.id },
        relations: { players: true },
      }),
      this.events.find({
        where: { fixtureId: f.id },
        order: { sortOrder: 'ASC' },
      }),
    ]);
    const statsOf = (teamId: number): MatchTeamStatsView | null => {
      const s = stats.find((x) => x.teamId === teamId);
      if (!s) return null;
      return {
        shotsTotal: s.shotsTotal,
        shotsOnGoal: s.shotsOnGoal,
        shotsOffGoal: s.shotsOffGoal,
        shotsBlocked: s.shotsBlocked,
        shotsInsideBox: s.shotsInsideBox,
        shotsOutsideBox: s.shotsOutsideBox,
        possession: s.possession,
        corners: s.corners,
        fouls: s.fouls,
        offsides: s.offsides,
        yellowCards: s.yellowCards,
        redCards: s.redCards,
        saves: s.saves,
        passesTotal: s.passesTotal,
        passesAccurate: s.passesAccurate,
        passesPct: s.passesPct,
        expectedGoals: s.expectedGoals,
        goalsPrevented: s.goalsPrevented,
      };
    };
    const lineupOf = (teamId: number): LineupView | null => {
      const l = lineups.find((x) => x.teamId === teamId);
      if (!l) return null;
      const players = [...l.players].sort((a, b) => a.sortOrder - b.sortOrder);
      const view = (p: (typeof players)[number]) => ({
        player: { apiFootballId: p.playerApiId, name: p.playerName },
        number: p.number,
        position: p.position,
        grid: p.grid,
      });
      return {
        formation: l.formation,
        coach:
          l.coachApiId === null && l.coachName === null
            ? null
            : { apiFootballId: l.coachApiId, name: l.coachName },
        startXI: players.filter((p) => p.isStarter).map(view),
        substitutes: players.filter((p) => !p.isStarter).map(view),
      };
    };
    const { status, updatedAt } = matchDataStatus(
      f.statusShort,
      f.detailsFetchedAt,
      f.liveDetailsAt,
    );
    const home = lineupOf(f.homeTeamId);
    const away = lineupOf(f.awayTeamId);
    const lineupsPublished = Boolean(home && away);
    return {
      dataStatus: status,
      updatedAt: updatedAt ? updatedAt.toISOString() : null,
      lineupsPublished,
      lineupsMessage: lineupsPublished
        ? null
        : status === 'pre_match'
          ? 'Las alineaciones todavía no están publicadas; suelen salir alrededor de una hora antes del inicio.'
          : 'API-Football no tiene las alineaciones de este partido.',
      detailsFetchedAt: f.detailsFetchedAt
        ? f.detailsFetchedAt.toISOString()
        : null,
      statistics: { home: statsOf(f.homeTeamId), away: statsOf(f.awayTeamId) },
      lineups: { home, away },
      events: events.map(toEventView),
    };
  }
}
