import { SUPPORTED_LEAGUES } from '../football/leagues.catalog';
import { type FixtureScoreState, isPlayed } from '../football/fixture-result';

/** Máximo de resultados fijados por escenario. */
export const MAX_FIXED_RESULTS = 10;
/** Goles máximos de un marcador fijado (el servicio acepta 0..20). */
export const MAX_FIXED_GOALS = 20;

export const OUTCOMES = ['home', 'draw', 'away'] as const;
export type Outcome = (typeof OUTCOMES)[number];
export const VENUES = ['home', 'neutral'] as const;
export type Venue = (typeof VENUES)[number];

/** Error de validación: el mensaje está en español y se muestra tal cual. */
export class ScenarioValidationError extends Error {}

export type FixedResultInput =
  | { fixtureId: number; kind: 'result'; result: Outcome }
  | { fixtureId: number; kind: 'score'; homeGoals: number; awayGoals: number };

export interface ScenarioInput {
  league: number;
  fixedResults: FixedResultInput[];
}

export interface HypotheticalInput {
  league: number;
  homeTeamId: number;
  awayTeamId: number;
  venue: Venue;
}

const fail = (message: string): never => {
  throw new ScenarioValidationError(message);
};

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

const isPositiveInt = (v: unknown): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v > 0;

function rejectUnknownKeys(
  obj: Record<string, unknown>,
  allowed: readonly string[],
  where: string,
) {
  const extra = Object.keys(obj).filter((k) => !allowed.includes(k));
  if (extra.length) {
    fail(
      `${where}: ${extra.length === 1 ? 'campo desconocido' : 'campos desconocidos'} ${extra.map((k) => `«${k}»`).join(', ')}.`,
    );
  }
}

/** league de la query o del cuerpo: id de API-Football de una liga del catálogo. */
export function parseLeague(raw: unknown): number {
  const n =
    typeof raw === 'number'
      ? raw
      : typeof raw === 'string' && /^\d+$/.test(raw.trim())
        ? Number(raw)
        : NaN;
  if (!Number.isInteger(n)) {
    fail(
      'Falta la liga (league): id de API-Football, por ejemplo 39 para la Premier League.',
    );
  }
  if (!SUPPORTED_LEAGUES.some((l) => l.apiFootballId === n)) {
    fail(
      `La liga ${n} no está soportada. Ligas: ${SUPPORTED_LEAGUES.map((l) => `${l.name} (${l.apiFootballId})`).join(', ')}.`,
    );
  }
  return n;
}

export function leagueName(league: number): string {
  return (
    SUPPORTED_LEAGUES.find((l) => l.apiFootballId === league)?.name ??
    String(league)
  );
}

/** Forma del cuerpo de POST /api/scenarios/simulation (sin tocar la base). */
export function parseScenarioBody(body: unknown): ScenarioInput {
  if (!isObject(body)) {
    fail('Manda un objeto JSON con league y fixedResults.');
  }
  const b = body as Record<string, unknown>;
  rejectUnknownKeys(b, ['league', 'fixedResults'], 'Escenario');
  const league = parseLeague(b.league);
  const raw = b.fixedResults ?? [];
  if (!Array.isArray(raw)) {
    fail(
      'fixedResults debe ser una lista de resultados fijados: [{ fixtureId, result }] o [{ fixtureId, homeGoals, awayGoals }].',
    );
  }
  const list = raw as unknown[];
  if (list.length > MAX_FIXED_RESULTS) {
    fail(
      `Puedes fijar hasta ${MAX_FIXED_RESULTS} resultados; mandaste ${list.length}.`,
    );
  }

  const seen = new Set<number>();
  const fixedResults = list.map((item, i): FixedResultInput => {
    const n = i + 1;
    if (!isObject(item)) {
      return fail(
        `El resultado fijado ${n} debe ser un objeto con fixtureId y result, o fixtureId, homeGoals y awayGoals.`,
      );
    }
    if (!isPositiveInt(item.fixtureId)) {
      return fail(
        `Al resultado fijado ${n} le falta fixtureId: el id del partido de /api/scenarios/fixtures.`,
      );
    }
    const id = item.fixtureId;
    const where = `Partido ${id}`;
    rejectUnknownKeys(
      item,
      ['fixtureId', 'result', 'homeGoals', 'awayGoals'],
      where,
    );
    if (seen.has(id)) {
      fail(`El partido ${id} está repetido: fija cada partido una sola vez.`);
    }
    seen.add(id);

    const hasResult = item.result !== undefined && item.result !== null;
    const hasHome = item.homeGoals !== undefined && item.homeGoals !== null;
    const hasAway = item.awayGoals !== undefined && item.awayGoals !== null;
    if (hasResult && (hasHome || hasAway)) {
      fail(
        `${where}: manda el resultado (result) o el marcador (homeGoals y awayGoals), no los dos.`,
      );
    }
    if (hasResult) {
      if (!(OUTCOMES as readonly unknown[]).includes(item.result)) {
        fail(
          `${where}: result debe ser «home» (gana el local), «draw» (empate) o «away» (gana el visitante).`,
        );
      }
      return { fixtureId: id, kind: 'result', result: item.result as Outcome };
    }
    if (!hasHome && !hasAway) {
      fail(
        `${where}: falta el resultado (result: home, draw o away) o el marcador (homeGoals y awayGoals).`,
      );
    }
    if (!hasHome || !hasAway) {
      fail(`${where}: el marcador necesita homeGoals y awayGoals.`);
    }
    const goals = [item.homeGoals, item.awayGoals];
    if (
      !goals.every(
        (g) =>
          typeof g === 'number' &&
          Number.isInteger(g) &&
          g >= 0 &&
          g <= MAX_FIXED_GOALS,
      )
    ) {
      fail(
        `${where}: los goles deben ser números enteros entre 0 y ${MAX_FIXED_GOALS}.`,
      );
    }
    return {
      fixtureId: id,
      kind: 'score',
      homeGoals: item.homeGoals as number,
      awayGoals: item.awayGoals as number,
    };
  });
  return { league, fixedResults };
}

/** Lo que se necesita de un partido de la base para validarlo. */
export interface FixtureForCheck extends FixtureScoreState {
  id: number;
  seasonId: number;
  homeTeam: { name: string };
  awayTeam: { name: string };
}

/**
 * Cada partido fijado debe existir, ser de la temporada actual de la liga y
 * estar pendiente. Junta todos los problemas en un solo mensaje.
 */
export function checkFixturesPending(
  input: ScenarioInput,
  fixtures: Map<number, FixtureForCheck>,
  seasonId: number,
): void {
  const errors: string[] = [];
  for (const { fixtureId } of input.fixedResults) {
    const f = fixtures.get(fixtureId);
    if (!f) {
      errors.push(`El partido ${fixtureId} no existe.`);
      continue;
    }
    const name = `${f.homeTeam.name} vs ${f.awayTeam.name}`;
    if (f.seasonId !== seasonId) {
      errors.push(
        `${name} (partido ${fixtureId}) no es de la temporada actual de ${leagueName(input.league)}.`,
      );
    } else if (isPlayed(f)) {
      errors.push(
        `${name} (partido ${fixtureId}) ya se jugó (${f.homeGoals}-${f.awayGoals}); solo se pueden fijar partidos pendientes.`,
      );
    }
  }
  if (errors.length) fail(errors.join(' '));
}

/** Forma del cuerpo de POST /api/scenarios/hypothetical (sin tocar la base). */
export function parseHypotheticalBody(body: unknown): HypotheticalInput {
  if (!isObject(body)) {
    fail('Manda un objeto JSON con league, homeTeamId, awayTeamId y venue.');
  }
  const b = body as Record<string, unknown>;
  rejectUnknownKeys(
    b,
    ['league', 'homeTeamId', 'awayTeamId', 'venue'],
    'Partido hipotético',
  );
  const league = parseLeague(b.league);
  if (!isPositiveInt(b.homeTeamId)) {
    fail(
      'Falta homeTeamId: id de API-Football del equipo local (en cancha neutral, el primero).',
    );
  }
  if (!isPositiveInt(b.awayTeamId)) {
    fail(
      'Falta awayTeamId: id de API-Football del equipo visitante (en cancha neutral, el segundo).',
    );
  }
  if (b.homeTeamId === b.awayTeamId) {
    fail('Elige dos equipos distintos.');
  }
  if (!(VENUES as readonly unknown[]).includes(b.venue)) {
    fail(
      'venue debe ser «home» (el primero juega de local) o «neutral» (cancha neutral).',
    );
  }
  return {
    league,
    homeTeamId: b.homeTeamId as number,
    awayTeamId: b.awayTeamId as number,
    venue: b.venue as Venue,
  };
}

/** Los dos equipos deben jugar la temporada actual de la liga. */
export function checkTeamsInSeason(
  input: HypotheticalInput,
  seasonTeamApiIds: ReadonlySet<number>,
  knownNames: ReadonlyMap<number, string>,
): void {
  const missing = [input.homeTeamId, input.awayTeamId].filter(
    (id) => !seasonTeamApiIds.has(id),
  );
  if (!missing.length) return;
  const names = missing.map((id, i) =>
    knownNames.has(id)
      ? `${knownNames.get(id)} (${id})`
      : `${i === 0 ? 'El' : 'el'} equipo ${id}`,
  );
  fail(
    `${names.join(' y ')} no ${missing.length > 1 ? 'juegan' : 'juega'} la temporada actual de ${leagueName(input.league)}.`,
  );
}

/** Llave estable de un escenario: no depende del orden en que se fijaron los partidos. */
export function scenarioKey(
  fixed: { apiFixtureId: number; input: FixedResultInput }[],
): string {
  return [...fixed]
    .sort((a, b) => a.apiFixtureId - b.apiFixtureId)
    .map(({ apiFixtureId, input }) =>
      input.kind === 'result'
        ? `${apiFixtureId}:${input.result}`
        : `${apiFixtureId}:${input.homeGoals}-${input.awayGoals}`,
    )
    .join(',');
}
