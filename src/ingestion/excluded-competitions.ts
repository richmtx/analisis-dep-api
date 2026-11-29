import { EntityManager } from 'typeorm';
import { SUPPORTED_LEAGUE_IDS } from '../football/leagues.catalog';

/**
 * Competiciones que no se guardan aunque lleguen con los partidos de un equipo o
 * con un historial entre equipos. Es la única lista: para excluir otra, agrégala
 * aquí. Los partidos que ya estuvieran guardados se borran en la siguiente
 * corrida de la descarga de datos extra (o con `npm run purge:excluded`).
 *
 * Los amistosos ("Friendlies Clubs", "Friendlies"…) se excluyen por nombre y no
 * hace falta listarlos.
 */
export const EXCLUDED_COMPETITIONS: readonly {
  /** Id de la liga en API-Football. */
  apiFootballId: number;
  name: string;
  reason: string;
}[] = [
  {
    apiFootballId: 937,
    name: 'Emirates Cup',
    reason: 'Torneo de pretemporada',
  },
  { apiFootballId: 1236, name: 'Como Cup', reason: 'Torneo de pretemporada' },
  {
    apiFootballId: 1022,
    name: 'Premier League - Summer Series',
    reason: 'Torneo de pretemporada',
  },
  {
    apiFootballId: 1171,
    name: 'Coppa Italia Women',
    reason:
      'Femenil; la API lo asigna por error a equipos varoniles (Venezia W vs Frosinone)',
  },
];

const EXCLUDED_IDS = new Set(EXCLUDED_COMPETITIONS.map((c) => c.apiFootballId));

/** Amistosos por nombre ("Friendlies Clubs", "Friendlies"). */
export function isFriendly(leagueName: string): boolean {
  return /friendl/i.test(leagueName);
}

/**
 * ¿Se descarta esta competición? Amistosos y las de EXCLUDED_COMPETITIONS. Las
 * seis ligas del catálogo nunca se excluyen.
 */
export function isExcludedCompetition(league: {
  id: number;
  name: string;
}): boolean {
  if (SUPPORTED_LEAGUE_IDS.includes(league.id)) return false;
  return EXCLUDED_IDS.has(league.id) || isFriendly(league.name);
}

export interface PurgeSummary {
  competitions: { apiFootballId: number; name: string }[];
  fixtures: number;
  seasons: number;
  /** Equipos que solo aparecían en esos partidos. */
  teams: number;
}

/**
 * Borra lo ya guardado de las competiciones excluidas: sus partidos (y en
 * cascada estadísticas, alineaciones, eventos, cuotas y predicciones), sus
 * temporadas, la competición y los equipos que se quedan sin ningún partido.
 * Solo toca competiciones con is_catalog = 0.
 */
export async function purgeExcludedCompetitions(
  manager: EntityManager,
): Promise<PurgeSummary> {
  return manager.transaction(async (m) => {
    const candidates = await m.query<
      { id: number; apiFootballId: number; name: string }[]
    >(
      `SELECT id, api_football_id AS apiFootballId, name
       FROM competitions WHERE is_catalog = 0`,
    );
    const targets = candidates.filter((c) =>
      isExcludedCompetition({ id: Number(c.apiFootballId), name: c.name }),
    );
    const summary: PurgeSummary = {
      competitions: targets.map((c) => ({
        apiFootballId: Number(c.apiFootballId),
        name: c.name,
      })),
      fixtures: 0,
      seasons: 0,
      teams: 0,
    };
    if (!targets.length) return summary;
    const ids = targets.map((c) => Number(c.id));

    // Equipos de esos partidos: se borran después solo si quedan sin partidos.
    const teamRows = await m.query<{ id: number }[]>(
      `SELECT DISTINCT t.id FROM fixtures f
       JOIN teams t ON t.id IN (f.home_team_id, f.away_team_id)
       WHERE f.competition_id IN (?)`,
      [ids],
    );
    const teamIds = teamRows.map((r) => Number(r.id));

    const fixtures = await m.query<{ affectedRows: number }>(
      `DELETE f FROM fixtures f
       JOIN competitions c ON c.id = f.competition_id AND c.is_catalog = 0
       WHERE f.competition_id IN (?)`,
      [ids],
    );
    const seasons = await m.query<{ affectedRows: number }>(
      `DELETE s FROM seasons s
       JOIN competitions c ON c.id = s.competition_id AND c.is_catalog = 0
       WHERE s.competition_id IN (?)`,
      [ids],
    );
    await m.query(
      `DELETE FROM competitions WHERE is_catalog = 0 AND id IN (?)`,
      [ids],
    );

    let teams = 0;
    if (teamIds.length) {
      const res = await m.query<{ affectedRows: number }>(
        `DELETE t FROM teams t
         WHERE t.id IN (?)
           AND NOT EXISTS (SELECT 1 FROM fixtures f WHERE t.id IN (f.home_team_id, f.away_team_id))
           AND NOT EXISTS (SELECT 1 FROM fixture_team_stats s WHERE s.team_id = t.id)
           AND NOT EXISTS (SELECT 1 FROM fixture_lineups l WHERE l.team_id = t.id)
           AND NOT EXISTS (SELECT 1 FROM team_season_fetches ts WHERE ts.team_id = t.id)
           AND NOT EXISTS (SELECT 1 FROM head_to_head_fetches h WHERE t.id IN (h.team_a_id, h.team_b_id))`,
        [teamIds],
      );
      teams = res.affectedRows;
    }
    return {
      ...summary,
      fixtures: fixtures.affectedRows,
      seasons: seasons.affectedRows,
      teams,
    };
  });
}

/** Ids de API-Football excluidos (para mostrar o validar). */
export const EXCLUDED_COMPETITION_IDS: readonly number[] = [...EXCLUDED_IDS];

// Por si alguien agrega por error una liga del catálogo a la lista.
for (const id of EXCLUDED_IDS) {
  if (SUPPORTED_LEAGUE_IDS.includes(id)) {
    throw new Error(
      `EXCLUDED_COMPETITIONS no puede incluir la liga del catálogo ${id}`,
    );
  }
}
