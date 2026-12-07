import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, In, LessThan } from 'typeorm';
import { AnalysisService } from '../board/analysis.service';
import {
  type HistoryMatch,
  buildAllCompetitionsForm,
} from '../board/match-history.util';
import {
  HeadToHeadFetch,
  TeamSeasonFetch,
} from '../enrichment/entities/enrichment-fetch.entity';
import { Fixture } from '../football/entities/fixture.entity';
import { Season } from '../football/entities/season.entity';
import { Team } from '../football/entities/team.entity';
import { FINISHED_STATUSES } from '../football/fixture-status';
import { SUPPORTED_LEAGUES } from '../football/leagues.catalog';
import { roundPhase, seasonLabel } from '../football/season-label';
import { Standings } from '../standings/standings.entity';
import { standingFor } from './compare-standings';
import {
  type LastOption,
  MEASURES,
  type StoredStats,
  type TeamMatchRow,
  compareStats,
  leagueAverages,
  resultText,
  rowsForFixture,
  teamStats,
} from './compare-stats';
import { COMPARE_DEFINITIONS } from './compare.definitions';
import type {
  CompareResponse,
  CompareTeamView,
  CompareTeamsResponse,
  FormEntryView,
  StandingView,
  TeamRefView,
} from './compare.types';
import { ModelRatingsCache, type RatingsResult } from './model-ratings.cache';

const FORM_LENGTH = 5;
const H2H_LENGTH = 10;

type Json = Record<string, unknown>;

interface SeasonContext {
  league: { id: number; name: string };
  season: Season;
  label: string;
  /** Equipos que juegan la temporada, por id de API-Football. */
  teams: Map<number, Team>;
  standings: Standings | null;
  /** Ronda del último partido terminado, para elegir el grupo de la tabla en Liga MX. */
  latestRound: string;
}

const toRef = (t: Team): TeamRefView => ({
  apiFootballId: t.apiFootballId,
  id: t.id,
  name: t.name,
  logo: t.logo,
});

const num = (v: unknown): number | null =>
  v === null || v === undefined ? null : Number(v);

@Injectable()
export class CompareService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly analysis: AnalysisService,
    private readonly model: ModelRatingsCache,
  ) {}

  /** GET /api/compare/teams */
  async teams(league: number): Promise<CompareTeamsResponse> {
    const ctx = await this.context(league);
    const standing = (t: Team) =>
      ctx.standings
        ? standingFor(ctx.standings.groups, ctx.latestRound, t)
        : null;
    const someGroup = [...ctx.teams.values()]
      .map(standing)
      .find((s) => s !== null);
    return {
      league: ctx.league,
      season: { year: ctx.season.year, label: ctx.label },
      standingsGroup: someGroup?.group.name ?? null,
      standingsFetchedAt: ctx.standings?.fetchedAt.toISOString() ?? null,
      teams: [...ctx.teams.values()]
        .map((t) => ({
          ...toRef(t),
          rank: standing(t)?.row.rank ?? null,
        }))
        .sort((a, b) => a.name.localeCompare(b.name, 'es')),
    };
  }

  /** GET /api/compare */
  async compare(
    league: number,
    teamAApiId: number,
    teamBApiId: number,
    last: LastOption,
    now = new Date(),
  ): Promise<CompareResponse> {
    if (teamAApiId === teamBApiId) {
      throw new BadRequestException(
        'teamA y teamB deben ser equipos distintos.',
      );
    }
    const ctx = await this.context(league);
    const missing = [teamAApiId, teamBApiId].filter((id) => !ctx.teams.has(id));
    if (missing.length) {
      throw new BadRequestException(
        `${missing.length === 1 ? 'El equipo' : 'Los equipos'} ${missing.join(', ')} no ${missing.length === 1 ? 'juega' : 'juegan'} la temporada ${ctx.label} de ${ctx.league.name} (ver GET /api/compare/teams?league=${league}).`,
      );
    }
    const a = ctx.teams.get(teamAApiId)!;
    const b = ctx.teams.get(teamBApiId)!;

    const [model, leagueRows, formA, formB, h2h] = await Promise.all([
      this.model.get(league, [teamAApiId, teamBApiId], now),
      this.leagueRows(ctx.season.id),
      this.form(a, ctx, now),
      this.form(b, ctx, now),
      this.headToHead(a, b, now),
    ]);

    const leagueAvg = leagueAverages(leagueRows);
    const statsA = teamStats(a.id, leagueRows, last, leagueAvg);
    const statsB = teamStats(b.id, leagueRows, last, leagueAvg);

    const view = (t: Team, stats: typeof statsA, form: typeof formA) => {
      const standing = this.standingOf(t, ctx);
      return {
        team: toRef(t),
        model: this.modelOf(t, model),
        stats,
        form,
        standing,
        standingReason: standing
          ? null
          : ctx.standings
            ? 'El equipo no aparece en la tabla guardada.'
            : 'La tabla de posiciones de esta temporada aún no se ha descargado.',
      } satisfies CompareTeamView;
    };

    return {
      league: ctx.league,
      season: { year: ctx.season.year, label: ctx.label },
      filters: { last },
      generatedAt: now.toISOString(),
      teamA: view(a, statsA, formA),
      teamB: view(b, statsB, formB),
      modelLeague: model.ratings
        ? {
            league: (model.ratings.league as Json) ?? {},
            nTeams: num(model.ratings.n_teams),
            history: (model.history?.league as Json) ?? null,
            definitions: (model.ratings.definitions as Json) ?? {},
          }
        : null,
      modelStatus: {
        available: model.ratings !== null,
        date: model.date,
        reason: model.ratings
          ? null
          : `El servicio de modelos no respondió: ${model.ratingsError}`,
        historyReason: model.history
          ? null
          : `No se pudo obtener /ratings/history: ${model.historyError}`,
      },
      headToHead: h2h,
      measures: MEASURES.map((m) => ({ ...m })),
      comparison: compareStats(statsA, statsB),
      definitions: COMPARE_DEFINITIONS,
    };
  }

  // ------------------------------------------------------------- contexto

  private async context(league: number): Promise<SeasonContext> {
    const info = SUPPORTED_LEAGUES.find((l) => l.apiFootballId === league);
    if (!info) {
      throw new BadRequestException(
        `Liga ${league} no soportada. Ligas: ${SUPPORTED_LEAGUES.map((l) => l.apiFootballId).join(', ')}.`,
      );
    }
    const season = await this.dataSource
      .getRepository(Season)
      .createQueryBuilder('s')
      .innerJoin('s.competition', 'c')
      .where('c.apiFootballId = :league', { league })
      .andWhere('s.isCurrent = 1')
      .getOne();
    if (!season) {
      throw new NotFoundException(
        `No hay temporada actual cargada de ${info.name}.`,
      );
    }
    const [teams, rounds, standings, latest] = await Promise.all([
      this.dataSource
        .getRepository(Team)
        .createQueryBuilder('t')
        .where(
          't.id IN (SELECT home_team_id FROM fixtures WHERE season_id = :sid UNION SELECT away_team_id FROM fixtures WHERE season_id = :sid)',
          { sid: season.id },
        )
        .getMany(),
      this.dataSource
        .createQueryBuilder()
        .select('DISTINCT f.round', 'round')
        .from('fixtures', 'f')
        .where('f.season_id = :sid', { sid: season.id })
        .getRawMany<{ round: string }>(),
      this.dataSource
        .getRepository(Standings)
        .findOneBy({ seasonId: season.id }),
      this.dataSource.getRepository(Fixture).findOne({
        select: { id: true, round: true },
        where: {
          seasonId: season.id,
          statusShort: In([...FINISHED_STATUSES]),
        },
        order: { kickoffAt: 'DESC', id: 'DESC' },
      }),
    ]);
    return {
      league: { id: league, name: info.name },
      season,
      label: seasonLabel(
        league,
        season.year,
        rounds.map((r) => roundPhase(r.round)),
      ),
      teams: new Map(teams.map((t) => [t.apiFootballId, t])),
      standings,
      latestRound: latest?.round ?? '',
    };
  }

  // ----------------------------------------------------------- estadísticas

  /** Cada partido terminado de la temporada, desde los dos equipos. */
  async leagueRows(seasonId: number): Promise<TeamMatchRow[]> {
    const cols = (p: string) =>
      `${p}.team_id AS ${p}_team, ${p}.shots_total AS ${p}_shots, ${p}.shots_on_goal AS ${p}_sog,
       ${p}.corners AS ${p}_corners, ${p}.yellow_cards AS ${p}_yellow, ${p}.red_cards AS ${p}_red,
       ${p}.fouls AS ${p}_fouls, ${p}.possession AS ${p}_poss, ${p}.expected_goals AS ${p}_xg`;
    const rows = await this.dataSource.query<Json[]>(
      `SELECT f.id, f.kickoff_at AS kickoffAt, f.home_team_id AS homeTeamId, f.away_team_id AS awayTeamId,
              f.home_goals AS homeGoals, f.away_goals AS awayGoals, ${cols('hs')}, ${cols('aws')}
       FROM fixtures f
       LEFT JOIN fixture_team_stats hs ON hs.fixture_id = f.id AND hs.team_id = f.home_team_id
       LEFT JOIN fixture_team_stats aws ON aws.fixture_id = f.id AND aws.team_id = f.away_team_id
       WHERE f.season_id = ? AND f.status_short IN (?)
         AND f.home_goals IS NOT NULL AND f.away_goals IS NOT NULL`,
      [seasonId, [...FINISHED_STATUSES]],
    );
    const stats = (r: Json, p: string): StoredStats | null =>
      r[`${p}_team`] === null || r[`${p}_team`] === undefined
        ? null
        : {
            shotsTotal: num(r[`${p}_shots`]),
            shotsOnGoal: num(r[`${p}_sog`]),
            corners: num(r[`${p}_corners`]),
            yellowCards: num(r[`${p}_yellow`]),
            redCards: num(r[`${p}_red`]),
            fouls: num(r[`${p}_fouls`]),
            possession: num(r[`${p}_poss`]),
            expectedGoals: num(r[`${p}_xg`]),
          };
    return rows.flatMap((r) =>
      rowsForFixture({
        fixtureId: Number(r.id),
        kickoffAt: new Date(r.kickoffAt as string | Date),
        homeTeamId: Number(r.homeTeamId),
        awayTeamId: Number(r.awayTeamId),
        homeGoals: num(r.homeGoals),
        awayGoals: num(r.awayGoals),
        homeStats: stats(r, 'hs'),
        awayStats: stats(r, 'aws'),
      }),
    );
  }

  // ------------------------------------------------------------------ forma

  private async form(
    t: Team,
    ctx: SeasonContext,
    now: Date,
  ): Promise<CompareTeamView['form']> {
    const fetched = await this.dataSource
      .getRepository(TeamSeasonFetch)
      .findOneBy({ teamId: t.id, season: ctx.season.year });
    const [league, all] = await Promise.all([
      this.recentOf(t, now, ctx.season.competitionId),
      fetched ? this.recentOf(t, now) : Promise.resolve(null),
    ]);
    return {
      league,
      allCompetitions: all,
      allCompetitionsReason: fetched
        ? null
        : `Todavía no se descargan los partidos de ${t.name} en todas las competiciones de ${ctx.season.year} (los descarga la tarea de enriquecimiento).`,
    };
  }

  /** Últimos 5 terminados antes de `now` (en una competición o en todas). */
  private async recentOf(
    t: Team,
    now: Date,
    competitionId?: number,
  ): Promise<FormEntryView[]> {
    const base = {
      statusShort: In([...FINISHED_STATUSES]),
      kickoffAt: LessThan(now),
      ...(competitionId ? { competitionId } : {}),
    };
    const rows = await this.dataSource.getRepository(Fixture).find({
      where: [
        { ...base, homeTeamId: t.id },
        { ...base, awayTeamId: t.id },
      ],
      relations: { competition: true, homeTeam: true, awayTeam: true },
      order: { kickoffAt: 'DESC', id: 'DESC' },
      // De más por si alguno no trae marcador.
      take: FORM_LENGTH * 2,
    });
    const teams = new Map<number, Team>();
    const history: HistoryMatch[] = rows.map((f) => {
      teams.set(f.homeTeam.id, f.homeTeam);
      teams.set(f.awayTeam.id, f.awayTeam);
      return {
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
      };
    });
    return buildAllCompetitionsForm(t.id, history, now, FORM_LENGTH).map(
      (e) => ({
        ...e,
        opponent: toRef(teams.get(e.opponent.id)!),
        resultText: resultText(e.result),
      }),
    );
  }

  // -------------------------------------------------------------- tabla

  private standingOf(t: Team, ctx: SeasonContext): StandingView | null {
    if (!ctx.standings) return null;
    const found = standingFor(ctx.standings.groups, ctx.latestRound, t);
    if (!found) return null;
    const { group, row } = found;
    return {
      group: group.name,
      fetchedAt: ctx.standings.fetchedAt.toISOString(),
      rank: row.rank,
      points: row.points,
      played: row.all.played,
      win: row.all.win,
      draw: row.all.draw,
      lose: row.all.lose,
      goalsFor: row.all.goalsFor,
      goalsAgainst: row.all.goalsAgainst,
      goalsDiff: row.goalsDiff,
      form: row.form,
      description: row.description,
    };
  }

  // -------------------------------------------------------------- modelo

  private modelOf(t: Team, m: RatingsResult): CompareTeamView['model'] {
    if (!m.ratings) return null;
    const byTeam = (list: unknown) =>
      Array.isArray(list)
        ? ((list as Json[]).find(
            (x) => Number(x.team_id) === t.apiFootballId,
          ) ?? null)
        : null;
    const h = m.history ? byTeam(m.history.teams) : null;
    return {
      rating: byTeam(m.ratings.teams),
      history: h && Array.isArray(h.points) ? (h.points as Json[]) : null,
    };
  }

  // ------------------------------------------------------ historial directo

  /**
   * Lo mismo que usa /api/fixtures/:id/full (AnalysisService.headToHeadFor):
   * lee la tabla fixtures, que la tarea de enriquecimiento llena con
   * /fixtures/headtohead y su caché (head_to_head_fetches). No llama a API-Football.
   */
  private async headToHead(
    a: Team,
    b: Team,
    now: Date,
  ): Promise<CompareResponse['headToHead']> {
    const [h2h, fetch] = await Promise.all([
      this.analysis.headToHeadFor(
        { homeTeamId: a.id, awayTeamId: b.id, kickoffAt: now },
        H2H_LENGTH,
      ),
      this.dataSource.getRepository(HeadToHeadFetch).findOneBy({
        teamAId: Math.min(a.id, b.id),
        teamBId: Math.max(a.id, b.id),
      }),
    ]);
    const goalsOf = (id: number) =>
      h2h.matches.reduce(
        (acc, m) =>
          acc +
          (m.home.id === id ? m.score.home : 0) +
          (m.away.id === id ? m.score.away : 0),
        0,
      );
    return {
      matches: h2h.matches.map((m) => ({
        fixtureId: m.fixtureId,
        date: m.date,
        competition: m.competition,
        home: m.home,
        away: m.away,
        score: m.score,
        penalties: m.penalties,
        winner:
          m.winnerTeamId === a.id
            ? 'teamA'
            : m.winnerTeamId === b.id
              ? 'teamB'
              : null,
      })),
      summary: {
        matches: h2h.summary.matches,
        teamAWins: h2h.summary.homeTeamWins,
        teamBWins: h2h.summary.awayTeamWins,
        draws: h2h.summary.draws,
        goals: { teamA: goalsOf(a.id), teamB: goalsOf(b.id) },
      },
      fetchedAt: fetch?.fetchedAt.toISOString() ?? null,
    };
  }
}
