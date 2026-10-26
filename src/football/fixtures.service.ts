import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ListFixturesQuery } from './dto/list-fixtures.query';
import { Fixture } from './entities/fixture.entity';
import { MEXICO_TZ, utcRangeForLocalDay } from './timezone.util';

type HomeAway = { home: number | null; away: number | null };

export interface FixtureView {
  id: number;
  apiFootballId: number;
  round: string;
  /** ISO 8601 en UTC. */
  kickoffAt: string;
  status: string;
  homeTeam: { id: number; name: string; logo: string | null };
  awayTeam: { id: number; name: string; logo: string | null };
  venue: { id: number; name: string; city: string | null } | null;
  referee: string | null;
  goals: HomeAway;
  score: {
    halftime: HomeAway;
    fulltime: HomeAway;
    extratime: HomeAway;
    penalty: HomeAway;
  };
}

@Injectable()
export class FixturesService {
  constructor(
    @InjectRepository(Fixture)
    private readonly fixtures: Repository<Fixture>,
  ) {}

  async list({
    league,
    season,
    date,
  }: ListFixturesQuery): Promise<FixtureView[]> {
    const qb = this.fixtures
      .createQueryBuilder('f')
      .innerJoin('f.competition', 'c')
      .innerJoin('f.season', 's')
      .innerJoinAndSelect('f.homeTeam', 'home')
      .innerJoinAndSelect('f.awayTeam', 'away')
      .leftJoinAndSelect('f.venue', 'v')
      .where('c.apiFootballId = :league', { league })
      .andWhere('s.year = :season', { season })
      .orderBy('f.kickoffAt', 'ASC')
      .addOrderBy('f.id', 'ASC');

    if (date) {
      const { start, end } = utcRangeForLocalDay(date, MEXICO_TZ);
      qb.andWhere('f.kickoffAt >= :start AND f.kickoffAt < :end', {
        start,
        end,
      });
    }

    return (await qb.getMany()).map(toView);
  }
}

function toView(f: Fixture): FixtureView {
  return {
    id: f.id,
    apiFootballId: f.apiFootballId,
    round: f.round,
    kickoffAt: f.kickoffAt.toISOString(),
    status: f.statusShort,
    homeTeam: {
      id: f.homeTeam.id,
      name: f.homeTeam.name,
      logo: f.homeTeam.logo,
    },
    awayTeam: {
      id: f.awayTeam.id,
      name: f.awayTeam.name,
      logo: f.awayTeam.logo,
    },
    venue: f.venue
      ? { id: f.venue.id, name: f.venue.name, city: f.venue.city }
      : null,
    referee: f.referee,
    goals: { home: f.homeGoals, away: f.awayGoals },
    score: {
      halftime: { home: f.halftimeHome, away: f.halftimeAway },
      fulltime: { home: f.fulltimeHome, away: f.fulltimeAway },
      extratime: { home: f.extratimeHome, away: f.extratimeAway },
      penalty: { home: f.penaltyHome, away: f.penaltyAway },
    },
  };
}
