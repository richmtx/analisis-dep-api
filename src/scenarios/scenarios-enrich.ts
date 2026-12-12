import { MEXICO_TZ, localDateTimeOf } from '../football/timezone.util';

type Json = Record<string, unknown>;

export interface TeamInfo {
  /** teams.id */
  id: number;
  apiFootballId: number;
  name: string;
  logo: string | null;
}

const isObject = (v: unknown): v is Json =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

const list = (v: unknown): Json[] =>
  Array.isArray(v) ? v.filter(isObject) : [];

/** Partidos de la respuesta: pendientes y resultados fijados del escenario. */
function fixtureLists(raw: Json): Json[] {
  const scenario = isObject(raw.scenario) ? raw.scenario : {};
  return [...list(raw.pending_fixtures), ...list(scenario.fixed_results)];
}

/** Ids de API-Football de todos los equipos que nombra la respuesta. */
export function collectTeamIds(raw: Json): number[] {
  const ids = new Set<number>();
  const add = (ref: unknown) => {
    if (isObject(ref) && typeof ref.team_id === 'number') ids.add(ref.team_id);
  };
  list(raw.teams).forEach(add);
  for (const f of fixtureLists(raw)) {
    add(f.home_team);
    add(f.away_team);
  }
  add(raw.home_team);
  add(raw.away_team);
  return [...ids];
}

/** Ids de API-Football de los partidos que nombra la respuesta. */
export function collectFixtureIds(raw: Json): number[] {
  return [
    ...new Set(
      fixtureLists(raw)
        .map((f) => f.fixture_id)
        .filter((id): id is number => typeof id === 'number'),
    ),
  ];
}

function enrichTeam(ref: unknown, teams: Map<number, TeamInfo>): unknown {
  if (!isObject(ref) || typeof ref.team_id !== 'number') return ref;
  const t = teams.get(ref.team_id);
  return {
    ...ref,
    db_id: t?.id ?? ref.db_id ?? null,
    name: t?.name ?? ref.name ?? null,
    logo: t?.logo ?? null,
  };
}

function enrichFixture(
  f: Json,
  teams: Map<number, TeamInfo>,
  fixtureDbIds: Map<number, number>,
): Json {
  const kickoff =
    typeof f.kickoff_at === 'string' ? new Date(f.kickoff_at) : null;
  return {
    ...f,
    // Id interno: el mismo que /api/scenarios/fixtures y fixedResults[].fixtureId.
    db_id:
      typeof f.fixture_id === 'number'
        ? (fixtureDbIds.get(f.fixture_id) ?? null)
        : null,
    ...(kickoff && !Number.isNaN(kickoff.getTime())
      ? { kickoff_local: localDateTimeOf(kickoff, MEXICO_TZ).iso }
      : {}),
    home_team: enrichTeam(f.home_team, teams),
    away_team: enrichTeam(f.away_team, teams),
  };
}

/**
 * Respuesta del servicio de modelos con nombre y escudo de cada equipo desde
 * la base (y su id interno), sin cambiar nada más. No modifica `raw`.
 */
export function enrichModelResponse(
  raw: Json,
  teams: Map<number, TeamInfo>,
  fixtureDbIds: Map<number, number>,
): Json {
  const out: Json = { ...raw };
  if (Array.isArray(raw.teams)) {
    out.teams = raw.teams.map((t) => enrichTeam(t, teams));
  }
  if (Array.isArray(raw.pending_fixtures)) {
    out.pending_fixtures = list(raw.pending_fixtures).map((f) =>
      enrichFixture(f, teams, fixtureDbIds),
    );
  }
  if (isObject(raw.scenario)) {
    out.scenario = {
      ...raw.scenario,
      fixed_results: list(raw.scenario.fixed_results).map((f) =>
        enrichFixture(f, teams, fixtureDbIds),
      ),
    };
  }
  if ('home_team' in raw) out.home_team = enrichTeam(raw.home_team, teams);
  if ('away_team' in raw) out.away_team = enrichTeam(raw.away_team, teams);
  return out;
}
