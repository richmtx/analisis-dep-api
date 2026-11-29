import type { EntityManager } from 'typeorm';
import { scoreOf, toCompetitor } from '../board/board.mappers';
import type {
  Competitor,
  FixtureStatusView,
  ScoreView,
} from '../board/board.types';
import { translateRound } from '../board/round.util';
import type { Fixture } from '../football/entities/fixture.entity';
import { describeStatus } from '../football/fixture-status';
import { SUPPORTED_LEAGUES } from '../football/leagues.catalog';
import { roundPhase, seasonLabel } from '../football/season-label';

/** Datos del partido que comparten la bitácora de mercados y /api/picks. */
export interface FixtureHeader {
  /** Id interno del partido (el de /api/fixtures/:id/full). */
  fixtureId: string;
  /** ISO 8601 en UTC. */
  kickoffAt: string;
  league: { id: number; name: string };
  season: { year: number; label: string };
  round: string;
  home: Competitor;
  away: Competitor;
  status: FixtureStatusView;
  /** null si no ha empezado. halftime y fulltime (minuto 90) son los que se califican. */
  score: ScoreView | null;
}

/** `f` con competition, season, homeTeam y awayTeam cargados. */
export function fixtureHeader(
  f: Fixture,
  phases: Map<number, string[]>,
): FixtureHeader {
  const leagueId = f.competition.apiFootballId;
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
    score: scoreOf(f),
  };
}

/** Fases de las rondas por temporada, para la etiqueta de Liga MX. */
export async function loadSeasonPhases(
  manager: EntityManager,
  seasonIds: number[],
): Promise<Map<number, string[]>> {
  const ids = [...new Set(seasonIds)];
  const out = new Map<number, string[]>();
  if (!ids.length) return out;
  const rows = await manager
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
