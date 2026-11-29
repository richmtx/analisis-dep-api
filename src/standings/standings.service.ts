import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { ApiFootballService } from '../api-football/api-football.service';
import { Competition } from '../football/entities/competition.entity';
import { Season } from '../football/entities/season.entity';
import { Team } from '../football/entities/team.entity';
import {
  ApiStandingsResponse,
  StandingsTableRow,
  buildStandingsTable,
  parseStandings,
  selectStandingsGroup,
  standingsAreStale,
} from './standings-parser';
import { Standings } from './standings.entity';

/** Como máximo una descarga cada 3 h por liga. */
export const STANDINGS_MAX_AGE_HOURS = 3;

export interface StandingsView {
  /** ISO 8601 de la descarga. */
  fetchedAt: string;
  /** Grupo o fase ("Premier League", "Liga MX: Apertura"). */
  group: string;
  rows: StandingsTableRow[];
}

@Injectable()
export class StandingsService {
  private readonly logger = new Logger(StandingsService.name);

  constructor(
    private readonly apiFootball: ApiFootballService,
    @InjectRepository(Standings)
    private readonly standings: Repository<Standings>,
    @InjectRepository(Competition)
    private readonly competitions: Repository<Competition>,
    @InjectRepository(Season)
    private readonly seasons: Repository<Season>,
    @InjectRepository(Team)
    private readonly teams: Repository<Team>,
  ) {}

  /**
   * Descarga la tabla de la temporada si nunca se descargó o tiene más de 3 h
   * (1 solicitud). Devuelve true si la descargó.
   */
  async refreshIfStale(leagueApiId: number, year: number): Promise<boolean> {
    const competition = await this.competitions.findOneBy({
      apiFootballId: leagueApiId,
    });
    const season = competition
      ? await this.seasons.findOneBy({ competitionId: competition.id, year })
      : null;
    if (!competition || !season) {
      throw new Error(
        `No está cargada la temporada ${year} de la liga ${leagueApiId}`,
      );
    }
    const current = await this.standings.findOneBy({ seasonId: season.id });
    if (
      !standingsAreStale(
        current?.fetchedAt ?? null,
        STANDINGS_MAX_AGE_HOURS,
        new Date(),
      )
    ) {
      return false;
    }
    const res = await this.apiFootball.getStandings(leagueApiId, year);
    const groups = parseStandings(res.data as unknown as ApiStandingsResponse);
    if (!groups.length) {
      throw new Error(
        `/standings no trae tabla para la liga ${leagueApiId} ${year}`,
      );
    }
    await this.standings.upsert(
      {
        competitionId: competition.id,
        seasonId: season.id,
        fetchedAt: new Date(),
        groups,
        rawResponseId: res.rawResponseId,
      },
      ['seasonId'],
    );
    this.logger.log(
      `Tabla de posiciones ${leagueApiId}/${year}: ${groups.map((g) => `${g.name} (${g.rows.length})`).join(', ')}`,
    );
    return true;
  }

  /**
   * Tabla de la temporada del partido con sus dos equipos marcados. null si no
   * hay tabla guardada de esa temporada (solo se descarga la actual) o si
   * ningún grupo tiene a los dos.
   */
  async forFixture(fixture: {
    seasonId: number;
    round: string;
    homeTeam: { apiFootballId: number };
    awayTeam: { apiFootballId: number };
  }): Promise<StandingsView | null> {
    const saved = await this.standings.findOneBy({
      seasonId: fixture.seasonId,
    });
    if (!saved) return null;
    const home = fixture.homeTeam.apiFootballId;
    const away = fixture.awayTeam.apiFootballId;
    const group = selectStandingsGroup(saved.groups, fixture.round, home, away);
    if (!group) return null;
    const teams = await this.teams.find({
      select: { id: true, apiFootballId: true },
      where: { apiFootballId: In(group.rows.map((r) => r.teamApiId)) },
    });
    return {
      fetchedAt: saved.fetchedAt.toISOString(),
      group: group.name,
      rows: buildStandingsTable(
        group,
        home,
        away,
        new Map(teams.map((t) => [t.apiFootballId, t.id])),
      ),
    };
  }
}
