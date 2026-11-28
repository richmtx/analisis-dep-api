import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { Fixture } from './entities/fixture.entity';
import { Season } from './entities/season.entity';
import { LIVE_STATUSES, NOT_STARTED_STATUSES } from './fixture-status';
import { SUPPORTED_LEAGUES, SupportedLeague } from './leagues.catalog';
import { roundPhase, seasonLabel } from './season-label';
import { MEXICO_TZ, localDateOf } from './timezone.util';

/** Estados cuya fecha no indica un día real de partido. */
const NOT_A_MATCH_DAY = ['PST', 'CANC'];

export interface SeasonRef {
  year: number;
  /** "2026/27", "Apertura 2026", "Apertura 2025 / Clausura 2026". */
  label: string;
  isCurrent: boolean;
}

export interface SeasonView extends SeasonRef {
  /** YYYY-MM-DD según API-Football. */
  startDate: string;
  endDate: string;
  fixtures: number;
  /** Días con partidos en hora de México (YYYY-MM-DD), ascendentes. */
  matchDays: string[];
}

export interface LeagueOverview extends SupportedLeague {
  currentSeason: (SeasonRef & { startDate: string; endDate: string }) | null;
  /** Próximo día con partidos por jugar o en juego, en hora de México. */
  nextMatchDay: { date: string; firstKickoffAt: string } | null;
}

@Injectable()
export class SeasonsService {
  constructor(
    @InjectRepository(Season)
    private readonly seasons: Repository<Season>,
    @InjectRepository(Fixture)
    private readonly fixtures: Repository<Fixture>,
  ) {}

  /** GET /api/leagues/:id/seasons, de la más reciente a la más antigua. */
  async listForLeague(leagueId: number): Promise<SeasonView[]> {
    if (!SUPPORTED_LEAGUES.some((l) => l.apiFootballId === leagueId)) {
      throw new NotFoundException(
        `La liga ${leagueId} no está en el catálogo (GET /api/leagues).`,
      );
    }
    const seasons = await this.seasons
      .createQueryBuilder('s')
      .innerJoin('s.competition', 'c')
      .where('c.apiFootballId = :leagueId', { leagueId })
      .orderBy('s.year', 'DESC')
      .getMany();
    if (!seasons.length) return [];

    const rows = await this.fixtures.find({
      select: {
        seasonId: true,
        kickoffAt: true,
        round: true,
        statusShort: true,
      },
      where: { seasonId: In(seasons.map((s) => s.id)) },
    });
    const bySeason = new Map<number, Fixture[]>();
    for (const f of rows) {
      bySeason.set(f.seasonId, [...(bySeason.get(f.seasonId) ?? []), f]);
    }

    return seasons.map((s) => {
      const fixtures = bySeason.get(s.id) ?? [];
      const days = new Set(
        fixtures
          .filter((f) => !NOT_A_MATCH_DAY.includes(f.statusShort))
          .map((f) => localDateOf(f.kickoffAt, MEXICO_TZ)),
      );
      return {
        year: s.year,
        label: seasonLabel(
          leagueId,
          s.year,
          fixtures.map((f) => roundPhase(f.round)),
        ),
        startDate: s.startDate,
        endDate: s.endDate,
        isCurrent: s.isCurrent,
        fixtures: fixtures.length,
        matchDays: [...days].sort(),
      };
    });
  }

  /** GET /api/leagues: el catálogo con la temporada actual y el próximo día con partidos. */
  async overview(): Promise<LeagueOverview[]> {
    const current = await this.seasons
      .createQueryBuilder('s')
      .innerJoinAndSelect('s.competition', 'c')
      .where('s.isCurrent = 1')
      .getMany();
    const currentOf = new Map(
      current.map((s) => [s.competition.apiFootballId, s]),
    );
    const phases = await this.phasesOf(current.map((s) => s.id));

    // Un partido sin empezar con hora muy pasada suele ser un dato viejo; se toleran 4 h.
    const since = new Date(Date.now() - 4 * 3_600_000);
    const next = await this.fixtures
      .createQueryBuilder('f')
      .innerJoin('f.competition', 'c')
      .select('c.apiFootballId', 'league')
      .addSelect('MIN(f.kickoffAt)', 'first')
      .where('f.statusShort IN (:...statuses)', {
        statuses: [...NOT_STARTED_STATUSES, ...LIVE_STATUSES],
      })
      .andWhere('f.kickoffAt >= :since', { since })
      .groupBy('c.apiFootballId')
      .getRawMany<{ league: number; first: Date | string }>();
    const nextOf = new Map(
      next.map((r) => [Number(r.league), utcDate(r.first)]),
    );

    return SUPPORTED_LEAGUES.map((l) => {
      const s = currentOf.get(l.apiFootballId);
      const first = nextOf.get(l.apiFootballId);
      return {
        ...l,
        currentSeason: s
          ? {
              year: s.year,
              label: seasonLabel(l.apiFootballId, s.year, phases.get(s.id)),
              isCurrent: true,
              startDate: s.startDate,
              endDate: s.endDate,
            }
          : null,
        nextMatchDay: first
          ? {
              date: localDateOf(first, MEXICO_TZ),
              firstKickoffAt: first.toISOString(),
            }
          : null,
      };
    });
  }

  /**
   * Temporada a la que pertenece un día del board: la de sus partidos; si no hay
   * partidos ese día, la que lo contiene entre su inicio y su fin. null si ninguna.
   */
  async forBoardDate(
    leagueId: number,
    competitionId: number,
    date: string,
    fixtureSeasonIds: number[],
  ): Promise<SeasonRef | null> {
    let season: Season | null = null;
    if (fixtureSeasonIds.length) {
      // Si un día mezclara temporadas, manda la más reciente.
      season = await this.seasons.findOne({
        where: { id: In(fixtureSeasonIds) },
        order: { year: 'DESC' },
      });
    } else {
      season = await this.seasons
        .createQueryBuilder('s')
        .where('s.competitionId = :competitionId', { competitionId })
        .andWhere('s.startDate <= :date AND s.endDate >= :date', { date })
        .orderBy('s.year', 'DESC')
        .getOne();
    }
    if (!season) return null;
    const phases = await this.phasesOf([season.id]);
    return {
      year: season.year,
      label: seasonLabel(leagueId, season.year, phases.get(season.id)),
      isCurrent: season.isCurrent,
    };
  }

  /** Fases de las rondas de cada temporada ("Apertura", "Clausura"…). */
  private async phasesOf(seasonIds: number[]): Promise<Map<number, string[]>> {
    const out = new Map<number, string[]>();
    if (!seasonIds.length) return out;
    const rows = await this.fixtures
      .createQueryBuilder('f')
      .select('f.seasonId', 'seasonId')
      .addSelect('f.round', 'round')
      .distinct(true)
      .where('f.seasonId IN (:...seasonIds)', { seasonIds })
      .getRawMany<{ seasonId: number; round: string }>();
    for (const r of rows) {
      const id = Number(r.seasonId);
      out.set(id, [...(out.get(id) ?? []), roundPhase(r.round)]);
    }
    return out;
  }
}

/** mysql2 devuelve Date; si llega como texto 'YYYY-MM-DD HH:MM:SS', está en UTC. */
function utcDate(v: Date | string): Date {
  return v instanceof Date ? v : new Date(`${v.replace(' ', 'T')}Z`);
}
