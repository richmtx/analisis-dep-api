import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, Repository } from 'typeorm';
import { ApiRawResponse } from '../api-football/entities/api-raw-response.entity';
import { OddsApiConfig } from '../config/configuration';
import { NOT_STARTED_STATUSES } from '../football/fixture-status';
import { SUPPORTED_LEAGUES } from '../football/leagues.catalog';
import { OddsSnapshot } from './entities/odds-snapshot.entity';
import { latestCaptureBefore, chooseMarket, removeMargin } from './market';
import { OddsApiClient, OddsApiEvent, OddsQuota } from './odds-api.client';
import { ODDS_SPORT_KEYS, ODDS_TEAM_ALIASES } from './odds.catalog';
import { FixtureCandidate, LeagueTeam, matchEvent } from './team-matching';

const HOUR_MS = 3_600_000;

export interface UnmatchedEvent {
  eventId: string;
  homeTeam: string;
  awayTeam: string;
  commenceTime: string;
  reason: string;
}

export interface LeagueCapture {
  league: number;
  sportKey: string;
  status: 'ok' | 'error' | 'skipped';
  /** Eventos que devolvió /odds. */
  events: number;
  /** Ya empezados: sus cuotas son en vivo y no se guardan. */
  inPlay: number;
  matched: number;
  /** Emparejados sin cuotas h2h de ninguna casa. */
  withoutOdds: number;
  saved: number;
  pinnacle: number;
  average: number;
  /** Nombres de The Odds API sin equivalencia en la liga. */
  unmatchedTeams: string[];
  unmatchedEvents: UnmatchedEvent[];
  credits: number;
  error?: string;
}

export interface OddsCaptureResult {
  status: 'success' | 'partial' | 'error' | 'skipped';
  capturedAt: Date;
  creditsSpent: number;
  remainingBefore: number | null;
  remainingAfter: number | null;
  saved: number;
  error: string | null;
  leagues: LeagueCapture[];
}

/** Cuotas que aplican a un partido según la regla "última captura antes de...". */
export type SnapshotLookup = Map<number, OddsSnapshot>;

@Injectable()
export class OddsService {
  private readonly logger = new Logger(OddsService.name);
  private readonly config: OddsApiConfig;

  constructor(
    config: ConfigService,
    private readonly client: OddsApiClient,
    private readonly dataSource: DataSource,
    @InjectRepository(OddsSnapshot)
    private readonly snapshots: Repository<OddsSnapshot>,
    @InjectRepository(ApiRawResponse)
    private readonly raw: Repository<ApiRawResponse>,
  ) {
    this.config = config.getOrThrow<OddsApiConfig>('oddsApi');
  }

  /** Créditos restantes según GET /sports (no gasta créditos). */
  async getQuota(): Promise<OddsQuota> {
    return (await this.client.getSports()).quota;
  }

  /**
   * Captura las cuotas h2h de las seis ligas: 1 crédito por liga con eventos.
   * No empieza si quedan menos de `minRemaining` créditos, y se detiene si
   * bajan de ahí a la mitad.
   */
  async capture(
    minRemaining: number,
    syncRunId: number | null,
  ): Promise<OddsCaptureResult> {
    const capturedAt = new Date();
    const remainingBefore = (await this.getQuota()).remaining;
    const base: OddsCaptureResult = {
      status: 'success',
      capturedAt,
      creditsSpent: 0,
      remainingBefore,
      remainingAfter: remainingBefore,
      saved: 0,
      error: null,
      leagues: [],
    };
    if (remainingBefore === null) {
      return {
        ...base,
        status: 'error',
        error: 'The Odds API no devolvió x-requests-remaining en /sports',
      };
    }
    if (remainingBefore < minRemaining) {
      return {
        ...base,
        status: 'skipped',
        error: `Quedan ${remainingBefore} créditos de The Odds API; el mínimo para capturar es ${minRemaining}.`,
      };
    }

    let remaining = remainingBefore;
    for (const { apiFootballId: league } of SUPPORTED_LEAGUES) {
      const sportKey = ODDS_SPORT_KEYS[league];
      const empty = emptyLeague(league, sportKey);
      if (remaining < minRemaining) {
        base.leagues.push({
          ...empty,
          status: 'skipped',
          error: `Quedan ${remaining} créditos (mínimo ${minRemaining})`,
        });
        continue;
      }
      try {
        const res = await this.client.getOdds(sportKey);
        const credits = res.quota.last ?? 0;
        base.creditsSpent += credits;
        if (res.quota.remaining !== null) remaining = res.quota.remaining;
        await this.saveRaw(sportKey, res.httpStatus, res.data);
        const result = await this.captureLeague(
          league,
          sportKey,
          res.data,
          capturedAt,
          syncRunId,
        );
        result.credits = credits;
        base.leagues.push(result);
        base.saved += result.saved;
      } catch (err) {
        const error = err instanceof Error ? err.message : String(err);
        this.logger.error(`Cuotas de la liga ${league}: ${error}`);
        base.leagues.push({ ...empty, status: 'error', error });
      }
    }
    base.remainingAfter = remaining;

    const ok = base.leagues.filter((l) => l.status === 'ok').length;
    const problems = base.leagues.filter((l) => l.status !== 'ok');
    base.status = !problems.length ? 'success' : ok ? 'partial' : 'error';
    base.error = problems.length
      ? problems.map((l) => `${l.league}: ${l.error}`).join(' | ')
      : null;
    return base;
  }

  private async captureLeague(
    league: number,
    sportKey: string,
    events: OddsApiEvent[],
    capturedAt: Date,
    syncRunId: number | null,
  ): Promise<LeagueCapture> {
    const out = emptyLeague(league, sportKey);
    out.status = 'ok';
    out.events = events.length;
    // Solo eventos sin empezar: las cuotas en vivo no son mercado previo.
    const upcoming = events.filter(
      (e) => new Date(e.commence_time).getTime() > capturedAt.getTime(),
    );
    out.inPlay = events.length - upcoming.length;
    if (!upcoming.length) return out;

    const tolerance = this.config.matchToleranceHours * HOUR_MS;
    const times = upcoming.map((e) => new Date(e.commence_time).getTime());
    const [teams, fixtures] = await Promise.all([
      this.leagueTeams(league),
      this.candidateFixtures(
        league,
        new Date(Math.min(...times) - tolerance),
        new Date(Math.max(...times) + tolerance),
      ),
    ]);
    const aliases = ODDS_TEAM_ALIASES[league] ?? {};
    const unknown = new Set<string>();
    const rows: Partial<OddsSnapshot>[] = [];
    const seen = new Set<number>();

    for (const event of upcoming) {
      const m = matchEvent(
        event,
        teams,
        aliases,
        fixtures,
        this.config.matchToleranceHours,
      );
      if (m.status !== 'matched') {
        const reason =
          m.status === 'unknown_team'
            ? `Sin equivalencia para: ${m.unknownTeams.join(', ')}`
            : m.reason;
        if (m.status === 'unknown_team') {
          m.unknownTeams.forEach((t) => unknown.add(t));
        }
        out.unmatchedEvents.push({
          eventId: event.id,
          homeTeam: event.home_team,
          awayTeam: event.away_team,
          commenceTime: event.commence_time,
          reason,
        });
        this.logger.warn(
          `Cuotas ${sportKey}: ${event.home_team} vs ${event.away_team} (${event.commence_time}) sin emparejar. ${reason}`,
        );
        continue;
      }
      // Dos eventos no deben caer en el mismo partido; si pasa, no se adivina cuál es.
      if (seen.has(m.fixture.id)) {
        out.unmatchedEvents.push({
          eventId: event.id,
          homeTeam: event.home_team,
          awayTeam: event.away_team,
          commenceTime: event.commence_time,
          reason: `Otro evento ya se emparejó con el partido ${m.fixture.id}`,
        });
        continue;
      }
      seen.add(m.fixture.id);
      out.matched++;

      const market = chooseMarket(
        event.bookmakers,
        event.home_team,
        event.away_team,
        this.config.preferredBookmaker,
      );
      if (!market) {
        out.withoutOdds++;
        continue;
      }
      const { probabilities: p, margin } = removeMargin(market.odds);
      rows.push({
        fixtureId: m.fixture.id,
        oddsEventId: event.id,
        bookmaker: market.bookmaker,
        bookmakers: market.bookmakers,
        homeOdds: market.odds.home,
        drawOdds: market.odds.draw,
        awayOdds: market.odds.away,
        homeProb: p.home,
        drawProb: p.draw,
        awayProb: p.away,
        margin,
        capturedAt,
        bookmakerUpdatedAt: market.lastUpdate
          ? new Date(market.lastUpdate)
          : null,
        syncRunId,
      });
      if (market.bookmaker === 'average') out.average++;
      else out.pinnacle++;
    }

    if (rows.length) await this.snapshots.insert(rows);
    out.saved = rows.length;
    out.unmatchedTeams = [...unknown].sort();
    this.logger.log(
      `Cuotas ${sportKey}: ${out.events} eventos, ${out.matched} emparejados, ${out.saved} guardados (${out.pinnacle} Pinnacle, ${out.average} promedio)`,
    );
    return out;
  }

  /** Equipos de la temporada actual de la liga. */
  private async leagueTeams(league: number): Promise<LeagueTeam[]> {
    const rows = await this.dataSource.query<
      { id: number; apiFootballId: number; name: string }[]
    >(
      `SELECT DISTINCT t.id, t.api_football_id AS apiFootballId, t.name
       FROM fixtures f
       JOIN seasons s ON s.id = f.season_id AND s.is_current = 1
       JOIN competitions c ON c.id = f.competition_id
       JOIN teams t ON t.id IN (f.home_team_id, f.away_team_id)
       WHERE c.api_football_id = ?`,
      [league],
    );
    return rows.map((r) => ({
      id: Number(r.id),
      apiFootballId: Number(r.apiFootballId),
      name: r.name,
    }));
  }

  private async candidateFixtures(
    league: number,
    from: Date,
    to: Date,
  ): Promise<FixtureCandidate[]> {
    const rows = await this.dataSource.query<
      {
        id: number;
        homeTeamId: number;
        awayTeamId: number;
        kickoffAt: Date;
      }[]
    >(
      `SELECT f.id, f.home_team_id AS homeTeamId, f.away_team_id AS awayTeamId,
              f.kickoff_at AS kickoffAt
       FROM fixtures f
       JOIN competitions c ON c.id = f.competition_id
       WHERE c.api_football_id = ? AND f.kickoff_at BETWEEN ? AND ?`,
      [league, from, to],
    );
    return rows.map((r) => ({
      id: Number(r.id),
      homeTeamId: Number(r.homeTeamId),
      awayTeamId: Number(r.awayTeamId),
      kickoffAt: new Date(r.kickoffAt),
    }));
  }

  private async saveRaw(sportKey: string, httpStatus: number, data: unknown) {
    const params = this.client.oddsParams();
    await this.raw.save(
      this.raw.create({
        endpoint: `odds-api:/sports/${sportKey}/odds`,
        params,
        paramsKey: Object.keys(params)
          .sort()
          .map((k) => `${k}=${params[k]}`)
          .join('&'),
        httpStatus,
        hasErrors: false,
        response: data,
      }),
    );
  }

  /**
   * Por partido: la última captura hecha antes de su inicio y, si se da `at`,
   * también antes de ese momento.
   */
  async latestBefore(
    fixtures: readonly { id: number; kickoffAt: Date }[],
    at?: Date,
  ): Promise<SnapshotLookup> {
    const out: SnapshotLookup = new Map();
    if (!fixtures.length) return out;
    const all = await this.snapshots.find({
      where: { fixtureId: In(fixtures.map((f) => f.id)) },
    });
    const byFixture = new Map<number, OddsSnapshot[]>();
    for (const s of all) {
      byFixture.set(s.fixtureId, [...(byFixture.get(s.fixtureId) ?? []), s]);
    }
    for (const f of fixtures) {
      const cutoff =
        at && at.getTime() < f.kickoffAt.getTime() ? at : f.kickoffAt;
      const s = latestCaptureBefore(byFixture.get(f.id) ?? [], cutoff);
      if (s) out.set(f.id, s);
    }
    return out;
  }

  /** Capturas guardadas por liga y cobertura de los partidos de las próximas horas. */
  async coverageByLeague(windowHours: number) {
    const now = new Date();
    const to = new Date(now.getTime() + windowHours * HOUR_MS);
    const totals = await this.dataSource.query<
      { league: number; snapshots: string; fixtures: string; last: Date }[]
    >(
      `SELECT c.api_football_id AS league, COUNT(*) AS snapshots,
              COUNT(DISTINCT o.fixture_id) AS fixtures, MAX(o.captured_at) AS last
       FROM odds_snapshots o
       JOIN fixtures f ON f.id = o.fixture_id
       JOIN competitions c ON c.id = f.competition_id
       GROUP BY c.api_football_id`,
    );
    const upcoming = await this.dataSource.query<
      { league: number; total: string; covered: string }[]
    >(
      `SELECT c.api_football_id AS league, COUNT(*) AS total,
              SUM(EXISTS (SELECT 1 FROM odds_snapshots o
                          WHERE o.fixture_id = f.id AND o.captured_at < f.kickoff_at)) AS covered
       FROM fixtures f
       JOIN competitions c ON c.id = f.competition_id
       WHERE f.status_short IN (?) AND f.kickoff_at > ? AND f.kickoff_at <= ?
       GROUP BY c.api_football_id`,
      [[...NOT_STARTED_STATUSES], now, to],
    );
    const t = new Map(totals.map((r) => [Number(r.league), r]));
    const u = new Map(upcoming.map((r) => [Number(r.league), r]));
    return SUPPORTED_LEAGUES.map((l) => ({
      league: l.apiFootballId,
      name: l.name,
      sportKey: ODDS_SPORT_KEYS[l.apiFootballId],
      snapshots: Number(t.get(l.apiFootballId)?.snapshots ?? 0),
      fixturesWithSnapshots: Number(t.get(l.apiFootballId)?.fixtures ?? 0),
      lastCapturedAt: t.get(l.apiFootballId)?.last ?? null,
      upcomingInWindow: Number(u.get(l.apiFootballId)?.total ?? 0),
      upcomingWithSnapshot: Number(u.get(l.apiFootballId)?.covered ?? 0),
    }));
  }
}

function emptyLeague(league: number, sportKey: string): LeagueCapture {
  return {
    league,
    sportKey,
    status: 'ok',
    events: 0,
    inPlay: 0,
    matched: 0,
    withoutOdds: 0,
    saved: 0,
    pinnacle: 0,
    average: 0,
    unmatchedTeams: [],
    unmatchedEvents: [],
    credits: 0,
  };
}
