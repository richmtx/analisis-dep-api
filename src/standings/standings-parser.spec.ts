import {
  ApiStandingsResponse,
  ApiStandingsRow,
  StandingsGroup,
  buildStandingsTable,
  parseStandings,
  selectStandingsGroup,
  standingsAreStale,
} from './standings-parser';

const apiRow = (
  rank: number,
  teamId: number,
  name: string,
  group: string,
  points: number,
): ApiStandingsRow => ({
  rank,
  team: { id: teamId, name },
  points,
  goalsDiff: 20 - rank * 3,
  group,
  form: rank === 1 ? 'WDWWW' : '',
  description: rank === 1 ? 'Promotion - Liga MX (Play Offs)' : null,
  all: {
    played: 17,
    win: 9,
    draw: 6,
    lose: 2,
    goals: { for: 27, against: 15 },
  },
  home: { played: 9, win: 6, draw: 1, lose: 2, goals: { for: 16, against: 9 } },
  away: { played: 8, win: 3, draw: 5, lose: 0, goals: { for: 11, against: 6 } },
});

// Forma real de /standings (Liga MX con Apertura y Clausura).
const RESPONSE: ApiStandingsResponse = {
  errors: [],
  response: [
    {
      league: {
        id: 262,
        season: 2025,
        standings: [
          [
            apiRow(2, 2287, 'Club America', 'Liga MX: Apertura', 30),
            apiRow(1, 2278, 'Guadalajara Chivas', 'Liga MX: Apertura', 33),
            apiRow(3, 2292, 'CF Pachuca', 'Liga MX: Apertura', 28),
          ],
          [
            apiRow(1, 2292, 'CF Pachuca', 'Liga MX: Clausura', 35),
            apiRow(2, 2287, 'Club America', 'Liga MX: Clausura', 31),
            apiRow(3, 2278, 'Guadalajara Chivas', 'Liga MX: Clausura', 25),
          ],
        ],
      },
    },
  ],
};

describe('parseStandings', () => {
  const groups = parseStandings(RESPONSE);

  it('un grupo por fase, con filas ordenadas por posición', () => {
    expect(groups.map((g) => g.name)).toEqual([
      'Liga MX: Apertura',
      'Liga MX: Clausura',
    ]);
    expect(groups[0].rows.map((r) => r.teamName)).toEqual([
      'Guadalajara Chivas',
      'Club America',
      'CF Pachuca',
    ]);
  });

  it('convierte totales, goles y forma (texto vacío → null)', () => {
    const [first, second] = groups[0].rows;
    expect(first).toMatchObject({
      rank: 1,
      teamApiId: 2278,
      points: 33,
      form: 'WDWWW',
      all: {
        played: 17,
        win: 9,
        draw: 6,
        lose: 2,
        goalsFor: 27,
        goalsAgainst: 15,
      },
    });
    expect(second.form).toBeNull();
  });

  it('respuesta vacía → sin grupos', () => {
    expect(parseStandings({ errors: [], response: [] })).toEqual([]);
  });
});

describe('selectStandingsGroup', () => {
  const groups = parseStandings(RESPONSE);
  const single: StandingsGroup[] = [groups[0]];

  it('un solo grupo con ambos equipos', () => {
    expect(selectStandingsGroup(single, 'Apertura - 5', 2287, 2278)?.name).toBe(
      'Liga MX: Apertura',
    );
  });

  it('Liga MX con dos fases: el de la fase de la ronda', () => {
    expect(
      selectStandingsGroup(groups, 'Clausura - 12', 2287, 2278)?.name,
    ).toBe('Liga MX: Clausura');
    expect(selectStandingsGroup(groups, 'Apertura - 3', 2287, 2278)?.name).toBe(
      'Liga MX: Apertura',
    );
  });

  it('ronda sin fase reconocible (liguilla): el último grupo', () => {
    expect(
      selectStandingsGroup(groups, 'Quarter-finals', 2287, 2278)?.name,
    ).toBe('Liga MX: Clausura');
  });

  it('si ningún grupo tiene a los dos equipos, null', () => {
    expect(selectStandingsGroup(groups, 'Apertura - 1', 2287, 9999)).toBeNull();
  });
});

describe('buildStandingsTable', () => {
  const [apertura] = parseStandings(RESPONSE);
  const table = buildStandingsTable(
    apertura,
    2287,
    2278,
    new Map([
      [2287, 11],
      [2278, 12],
    ]),
  );

  it('marca al local y al visitante del partido', () => {
    expect(table.map((r) => [r.team.name, r.highlight])).toEqual([
      ['Guadalajara Chivas', 'away'],
      ['Club America', 'home'],
      ['CF Pachuca', null],
    ]);
  });

  it('trae posición, puntos, PJ, G, E, P, GF, GC, diferencia y forma con el id interno', () => {
    expect(table[0]).toEqual({
      rank: 1,
      team: { id: 12, apiFootballId: 2278, name: 'Guadalajara Chivas' },
      points: 33,
      played: 17,
      win: 9,
      draw: 6,
      lose: 2,
      goalsFor: 27,
      goalsAgainst: 15,
      goalsDiff: 17,
      form: 'WDWWW',
      description: 'Promotion - Liga MX (Play Offs)',
      highlight: 'away',
    });
    expect(table[2].team.id).toBeNull(); // equipo sin fila en teams
  });
});

describe('standingsAreStale', () => {
  const now = new Date('2026-11-29T12:00:00Z');
  it('a lo más una descarga cada 3 h', () => {
    expect(standingsAreStale(null, 3, now)).toBe(true);
    expect(standingsAreStale(new Date('2026-11-29T09:00:00Z'), 3, now)).toBe(
      true,
    );
    expect(standingsAreStale(new Date('2026-11-29T09:30:00Z'), 3, now)).toBe(
      false,
    );
  });
});
