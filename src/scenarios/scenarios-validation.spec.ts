import {
  type FixtureForCheck,
  ScenarioValidationError,
  checkFixturesPending,
  checkTeamsInSeason,
  parseHypotheticalBody,
  parseLeague,
  parseScenarioBody,
  scenarioKey,
} from './scenarios-validation';

/** Mensaje de error de una validación (falla la prueba si no lanza). */
function messageOf(fn: () => unknown): string {
  try {
    fn();
  } catch (err) {
    expect(err).toBeInstanceOf(ScenarioValidationError);
    return (err as Error).message;
  }
  throw new Error('se esperaba un error de validación');
}

describe('parseLeague', () => {
  it('acepta el id como número o como texto', () => {
    expect(parseLeague(39)).toBe(39);
    expect(parseLeague('140')).toBe(140);
  });

  it('pide la liga si falta o no es número', () => {
    expect(messageOf(() => parseLeague(undefined))).toMatch(/Falta la liga/);
    expect(messageOf(() => parseLeague('abc'))).toMatch(/Falta la liga/);
  });

  it('rechaza una liga fuera del catálogo', () => {
    expect(messageOf(() => parseLeague(2))).toMatch(
      /La liga 2 no está soportada/,
    );
  });
});

describe('parseScenarioBody (POST /api/scenarios/simulation)', () => {
  it('acepta resultado o marcador', () => {
    expect(
      parseScenarioBody({
        league: 39,
        fixedResults: [
          { fixtureId: 10, result: 'away' },
          { fixtureId: 11, homeGoals: 2, awayGoals: 0 },
        ],
      }),
    ).toEqual({
      league: 39,
      fixedResults: [
        { fixtureId: 10, kind: 'result', result: 'away' },
        { fixtureId: 11, kind: 'score', homeGoals: 2, awayGoals: 0 },
      ],
    });
  });

  it('sin fixedResults es la simulación base', () => {
    expect(parseScenarioBody({ league: 39 }).fixedResults).toEqual([]);
  });

  it('máximo 10 resultados fijados', () => {
    const fixedResults = Array.from({ length: 11 }, (_, i) => ({
      fixtureId: i + 1,
      result: 'draw',
    }));
    expect(
      messageOf(() => parseScenarioBody({ league: 39, fixedResults })),
    ).toBe('Puedes fijar hasta 10 resultados; mandaste 11.');
    expect(() =>
      parseScenarioBody({
        league: 39,
        fixedResults: fixedResults.slice(0, 10),
      }),
    ).not.toThrow();
  });

  it('no se puede repetir un partido', () => {
    expect(
      messageOf(() =>
        parseScenarioBody({
          league: 39,
          fixedResults: [
            { fixtureId: 10, result: 'home' },
            { fixtureId: 10, homeGoals: 1, awayGoals: 1 },
          ],
        }),
      ),
    ).toBe('El partido 10 está repetido: fija cada partido una sola vez.');
  });

  it('resultado o marcador, no los dos', () => {
    expect(
      messageOf(() =>
        parseScenarioBody({
          league: 39,
          fixedResults: [
            { fixtureId: 10, result: 'home', homeGoals: 2, awayGoals: 0 },
          ],
        }),
      ),
    ).toBe(
      'Partido 10: manda el resultado (result) o el marcador (homeGoals y awayGoals), no los dos.',
    );
  });

  it('al menos uno de los dos', () => {
    expect(
      messageOf(() =>
        parseScenarioBody({ league: 39, fixedResults: [{ fixtureId: 10 }] }),
      ),
    ).toMatch(/^Partido 10: falta el resultado/);
  });

  it('el marcador necesita los dos goles, enteros de 0 a 20', () => {
    const one = (item: object) =>
      messageOf(() =>
        parseScenarioBody({
          league: 39,
          fixedResults: [{ fixtureId: 10, ...item }],
        }),
      );
    expect(one({ homeGoals: 1 })).toBe(
      'Partido 10: el marcador necesita homeGoals y awayGoals.',
    );
    expect(one({ homeGoals: -1, awayGoals: 0 })).toMatch(
      /enteros entre 0 y 20/,
    );
    expect(one({ homeGoals: 1.5, awayGoals: 0 })).toMatch(/enteros/);
    expect(one({ homeGoals: '2', awayGoals: 0 })).toMatch(/enteros/);
  });

  it('result solo home, draw o away', () => {
    expect(
      messageOf(() =>
        parseScenarioBody({
          league: 39,
          fixedResults: [{ fixtureId: 10, result: 'win' }],
        }),
      ),
    ).toMatch(/result debe ser «home»/);
  });

  it('fixtureId obligatorio y campos desconocidos rechazados', () => {
    expect(
      messageOf(() =>
        parseScenarioBody({ league: 39, fixedResults: [{ result: 'home' }] }),
      ),
    ).toMatch(/Al resultado fijado 1 le falta fixtureId/);
    expect(
      messageOf(() =>
        parseScenarioBody({
          league: 39,
          fixedResults: [{ fixtureId: 10, result: 'home', winner: 'x' }],
        }),
      ),
    ).toBe('Partido 10: campo desconocido «winner».');
    expect(
      messageOf(() => parseScenarioBody({ league: 39, fixed_results: [] })),
    ).toBe('Escenario: campo desconocido «fixed_results».');
  });

  it('fixedResults debe ser lista y el cuerpo un objeto', () => {
    expect(
      messageOf(() => parseScenarioBody({ league: 39, fixedResults: {} })),
    ).toMatch(/fixedResults debe ser una lista/);
    expect(messageOf(() => parseScenarioBody(null))).toMatch(/objeto JSON/);
  });
});

describe('checkFixturesPending', () => {
  const fixture = (over: Partial<FixtureForCheck>): FixtureForCheck => ({
    id: 10,
    seasonId: 5,
    statusShort: 'NS',
    homeGoals: null,
    awayGoals: null,
    homeTeam: { name: 'Arsenal' },
    awayTeam: { name: 'Bournemouth' },
    ...over,
  });
  const input = (...ids: number[]) =>
    parseScenarioBody({
      league: 39,
      fixedResults: ids.map((fixtureId) => ({ fixtureId, result: 'home' })),
    });

  it('acepta partidos pendientes de la temporada (también aplazados o en juego)', () => {
    const map = new Map([
      [10, fixture({})],
      [11, fixture({ id: 11, statusShort: 'PST' })],
      [12, fixture({ id: 12, statusShort: '2H', homeGoals: 1, awayGoals: 0 })],
    ]);
    expect(() => checkFixturesPending(input(10, 11, 12), map, 5)).not.toThrow();
  });

  it('rechaza partidos que no existen, de otra liga o temporada, o ya jugados', () => {
    const map = new Map([
      [11, fixture({ id: 11, seasonId: 99 })],
      [12, fixture({ id: 12, statusShort: 'FT', homeGoals: 2, awayGoals: 1 })],
    ]);
    expect(
      messageOf(() => checkFixturesPending(input(10, 11, 12), map, 5)),
    ).toBe(
      'El partido 10 no existe. ' +
        'Arsenal vs Bournemouth (partido 11) no es de la temporada actual de Premier League. ' +
        'Arsenal vs Bournemouth (partido 12) ya se jugó (2-1); solo se pueden fijar partidos pendientes.',
    );
  });

  it('un resultado adjudicado (AWD) cuenta como jugado', () => {
    const map = new Map([
      [10, fixture({ statusShort: 'AWD', homeGoals: 3, awayGoals: 0 })],
    ]);
    expect(messageOf(() => checkFixturesPending(input(10), map, 5))).toMatch(
      /ya se jugó \(3-0\)/,
    );
  });
});

describe('parseHypotheticalBody (POST /api/scenarios/hypothetical)', () => {
  const ok = { league: 39, homeTeamId: 42, awayTeamId: 50, venue: 'neutral' };

  it('acepta un cuerpo válido', () => {
    expect(parseHypotheticalBody(ok)).toEqual(ok);
    expect(parseHypotheticalBody({ ...ok, venue: 'home' }).venue).toBe('home');
  });

  it('los equipos deben ser distintos', () => {
    expect(
      messageOf(() => parseHypotheticalBody({ ...ok, awayTeamId: 42 })),
    ).toBe('Elige dos equipos distintos.');
  });

  it('venue solo home o neutral, y es obligatorio', () => {
    expect(
      messageOf(() => parseHypotheticalBody({ ...ok, venue: 'away' })),
    ).toMatch(/venue debe ser «home».*«neutral»/);
    expect(
      messageOf(() => parseHypotheticalBody({ ...ok, venue: undefined })),
    ).toMatch(/venue debe ser/);
  });

  it('ids de equipo obligatorios', () => {
    expect(
      messageOf(() => parseHypotheticalBody({ ...ok, homeTeamId: undefined })),
    ).toMatch(/Falta homeTeamId/);
    expect(
      messageOf(() => parseHypotheticalBody({ ...ok, awayTeamId: '50' })),
    ).toMatch(/Falta awayTeamId/);
  });

  it('liga obligatoria y del catálogo', () => {
    expect(
      messageOf(() => parseHypotheticalBody({ ...ok, league: 999 })),
    ).toMatch(/La liga 999 no está soportada/);
  });
});

describe('checkTeamsInSeason', () => {
  const input = parseHypotheticalBody({
    league: 39,
    homeTeamId: 42,
    awayTeamId: 541,
    venue: 'home',
  });

  it('ambos equipos deben jugar la temporada actual de la liga', () => {
    expect(() =>
      checkTeamsInSeason(input, new Set([42, 541]), new Map()),
    ).not.toThrow();
    expect(
      messageOf(() =>
        checkTeamsInSeason(
          input,
          new Set([42]),
          new Map([[541, 'Real Madrid']]),
        ),
      ),
    ).toBe('Real Madrid (541) no juega la temporada actual de Premier League.');
    expect(
      messageOf(() => checkTeamsInSeason(input, new Set(), new Map())),
    ).toBe(
      'El equipo 42 y el equipo 541 no juegan la temporada actual de Premier League.',
    );
  });
});

describe('scenarioKey', () => {
  it('no depende del orden de los resultados fijados', () => {
    const a = {
      apiFixtureId: 2,
      input: parseScenarioBody({
        league: 39,
        fixedResults: [{ fixtureId: 1, result: 'home' }],
      }).fixedResults[0],
    };
    const b = {
      apiFixtureId: 1,
      input: parseScenarioBody({
        league: 39,
        fixedResults: [{ fixtureId: 2, homeGoals: 0, awayGoals: 2 }],
      }).fixedResults[0],
    };
    expect(scenarioKey([a, b])).toBe('1:0-2,2:home');
    expect(scenarioKey([b, a])).toBe(scenarioKey([a, b]));
  });
});
