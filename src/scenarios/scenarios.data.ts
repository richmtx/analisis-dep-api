import { Injectable } from '@nestjs/common';
import { DataSource, In } from 'typeorm';
import { Fixture } from '../football/entities/fixture.entity';
import { Season } from '../football/entities/season.entity';
import { Team } from '../football/entities/team.entity';
import { PLAYED_STATUSES } from '../football/fixture-result';
import { roundPhase, seasonLabel } from '../football/season-label';
import { PreMatchPrediction } from '../predictions/entities/pre-match-prediction.entity';

export interface CurrentSeason {
  id: number;
  year: number;
  label: string;
}

/** Lecturas de la base para la página Escenarios (aparte para poder simularlas en pruebas). */
@Injectable()
export class ScenariosData {
  constructor(private readonly dataSource: DataSource) {}

  /** Temporada marcada como actual de la liga (id de API-Football). */
  async currentSeason(league: number): Promise<CurrentSeason | null> {
    const season = await this.dataSource
      .getRepository(Season)
      .createQueryBuilder('s')
      .innerJoin('s.competition', 'c')
      .where('c.apiFootballId = :league', { league })
      .andWhere('s.isCurrent = 1')
      .getOne();
    if (!season) return null;
    const rounds = await this.dataSource
      .createQueryBuilder()
      .select('DISTINCT f.round', 'round')
      .from('fixtures', 'f')
      .where('f.season_id = :sid', { sid: season.id })
      .getRawMany<{ round: string }>();
    return {
      id: season.id,
      year: season.year,
      label: seasonLabel(
        league,
        season.year,
        rounds.map((r) => roundPhase(r.round)),
      ),
    };
  }

  /**
   * Partidos de la temporada que el simulador considera pendientes: todo lo que
   * no está jugado (estado con resultado y marcador completo), por fecha.
   */
  pendingFixtures(seasonId: number): Promise<Fixture[]> {
    return this.dataSource
      .getRepository(Fixture)
      .createQueryBuilder('f')
      .innerJoinAndSelect('f.homeTeam', 'h')
      .innerJoinAndSelect('f.awayTeam', 'a')
      .where('f.seasonId = :sid', { sid: seasonId })
      .andWhere(
        'NOT (f.statusShort IN (:...played) AND f.homeGoals IS NOT NULL AND f.awayGoals IS NOT NULL)',
        { played: [...PLAYED_STATUSES] },
      )
      .orderBy('f.kickoffAt', 'ASC')
      .addOrderBy('f.id', 'ASC')
      .getMany();
  }

  /** Partidos por id interno, con sus equipos. */
  fixturesByIds(ids: number[]): Promise<Fixture[]> {
    if (!ids.length) return Promise.resolve([]);
    return this.dataSource.getRepository(Fixture).find({
      where: { id: In(ids) },
      relations: { homeTeam: true, awayTeam: true },
    });
  }

  /** Equipos que juegan la temporada. */
  seasonTeams(seasonId: number): Promise<Team[]> {
    return this.dataSource
      .getRepository(Team)
      .createQueryBuilder('t')
      .where(
        't.id IN (SELECT home_team_id FROM fixtures WHERE season_id = :sid UNION SELECT away_team_id FROM fixtures WHERE season_id = :sid)',
        { sid: seasonId },
      )
      .getMany();
  }

  teamsByApiIds(ids: number[]): Promise<Team[]> {
    if (!ids.length) return Promise.resolve([]);
    return this.dataSource
      .getRepository(Team)
      .findBy({ apiFootballId: In(ids) });
  }

  /** Partidos por id de API-Football (solo id e id de API). */
  fixtureIdsByApiIds(
    apiIds: number[],
  ): Promise<Pick<Fixture, 'id' | 'apiFootballId'>[]> {
    if (!apiIds.length) return Promise.resolve([]);
    return this.dataSource.getRepository(Fixture).find({
      select: { id: true, apiFootballId: true },
      where: { apiFootballId: In(apiIds) },
    });
  }

  /** Pronósticos de la bitácora de esos partidos. */
  forecasts(fixtureIds: number[]): Promise<PreMatchPrediction[]> {
    if (!fixtureIds.length) return Promise.resolve([]);
    return this.dataSource.getRepository(PreMatchPrediction).find({
      select: {
        fixtureId: true,
        response: true,
        computedAt: true,
        modelVersion: true,
      },
      where: { fixtureId: In(fixtureIds) },
    });
  }
}
