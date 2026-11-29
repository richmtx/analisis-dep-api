import type { ApiFixtureEvent } from '../api-football/models';
import {
  convertStat,
  parseEvent,
  parseLineup,
  parseTeamStatistics,
} from './details-parser';

describe('convertStat', () => {
  it('conteos: número, texto numérico y null → 0', () => {
    expect(convertStat(7, 'count')).toBe(7);
    expect(convertStat('12', 'count')).toBe(12);
    expect(convertStat(null, 'count')).toBe(0);
  });

  it('porcentajes: "37%" → 37, null se queda null', () => {
    expect(convertStat('37%', 'percent')).toBe(37);
    expect(convertStat('62.5%', 'percent')).toBe(62.5);
    expect(convertStat(null, 'percent')).toBeNull();
  });

  it('decimales: "1.23" → 1.23 y negativos', () => {
    expect(convertStat('1.23', 'decimal')).toBe(1.23);
    expect(convertStat('-1.08', 'decimal')).toBe(-1.08);
    expect(convertStat(null, 'decimal')).toBeNull();
  });

  it('un conteo negativo queda null', () => {
    expect(convertStat(-2, 'count')).toBeNull();
  });

  it('un texto que no es número queda null', () => {
    expect(convertStat('n/a', 'count')).toBeNull();
    expect(convertStat('', 'percent')).toBeNull();
  });
});

describe('parseTeamStatistics', () => {
  // Muestra real de API-Football (Toluca, Liga MX 2026).
  const sample = [
    { type: 'Shots on Goal', value: 6 },
    { type: 'Shots off Goal', value: 5 },
    { type: 'Total Shots', value: 15 },
    { type: 'Blocked Shots', value: 4 },
    { type: 'Shots insidebox', value: 11 },
    { type: 'Shots outsidebox', value: 4 },
    { type: 'Fouls', value: 13 },
    { type: 'Corner Kicks', value: 7 },
    { type: 'Offsides', value: 2 },
    { type: 'Ball Possession', value: '58%' },
    { type: 'Yellow Cards', value: 2 },
    { type: 'Red Cards', value: null },
    { type: 'Goalkeeper Saves', value: 3 },
    { type: 'Total passes', value: 512 },
    { type: 'Passes accurate', value: 441 },
    { type: 'Passes %', value: '86%' },
    { type: 'expected_goals', value: '1.87' },
    { type: 'goals_prevented', value: null },
    { type: 'Free Kicks', value: 14 }, // no se guarda
  ];

  it('convierte cada tipo a su campo', () => {
    expect(parseTeamStatistics(sample)).toEqual({
      shotsTotal: 15,
      shotsOnGoal: 6,
      shotsOffGoal: 5,
      shotsBlocked: 4,
      shotsInsideBox: 11,
      shotsOutsideBox: 4,
      possession: 58,
      corners: 7,
      fouls: 13,
      offsides: 2,
      yellowCards: 2,
      redCards: 0, // null → 0
      saves: 3,
      passesTotal: 512,
      passesAccurate: 441,
      passesPct: 86,
      expectedGoals: 1.87,
      goalsPrevented: null,
    });
  });

  it('lo que la API no trae queda null (partidos viejos sin xG ni pases %)', () => {
    const old = parseTeamStatistics([
      { type: 'Total Shots', value: 10 },
      { type: 'Ball Possession', value: '41%' },
    ]);
    expect(old.shotsTotal).toBe(10);
    expect(old.possession).toBe(41);
    expect(old.expectedGoals).toBeNull();
    expect(old.passesPct).toBeNull();
    expect(old.corners).toBeNull();
  });
});

describe('parseEvent', () => {
  const base: ApiFixtureEvent = {
    time: { elapsed: 46, extra: null },
    team: { id: 2281, name: 'Toluca' },
    player: { id: 35687, name: 'J. Angulo' },
    assist: { id: 362815, name: 'E. del Villar' },
    type: 'subst',
    detail: 'Substitution 1',
    comments: null,
  };

  it('en un cambio, player es quien sale y assist quien entra', () => {
    const e = parseEvent(base, 3);
    expect(e.subOutName).toBe('J. Angulo');
    expect(e.subOutApiId).toBe(35687);
    expect(e.subInName).toBe('E. del Villar');
    expect(e.subInApiId).toBe(362815);
    // Los campos originales se conservan tal cual.
    expect(e.playerName).toBe('J. Angulo');
    expect(e.assistName).toBe('E. del Villar');
    expect(e.sortOrder).toBe(3);
  });

  it('en un gol, assist es la asistencia y no hay sub_in/sub_out', () => {
    const e = parseEvent(
      {
        ...base,
        type: 'Goal',
        detail: 'Normal Goal',
        time: { elapsed: 90, extra: 3 },
      },
      0,
    );
    expect(e.subInName).toBeNull();
    expect(e.subOutName).toBeNull();
    expect(e.assistName).toBe('E. del Villar');
    expect(e.extra).toBe(3);
  });

  it('conserva minutos negativos (tarjetas antes del inicio) y recorta textos largos', () => {
    const e = parseEvent(
      {
        ...base,
        type: 'Card',
        detail: 'Yellow Card',
        time: { elapsed: -5, extra: null },
        comments: 'x'.repeat(300),
      },
      2,
    );
    expect(e.elapsed).toBe(-5);
    expect(e.comments).toHaveLength(255);
  });

  it('tolera jugador y asistencia nulos', () => {
    const e = parseEvent(
      {
        ...base,
        type: 'Card',
        detail: 'Yellow Card',
        assist: { id: null, name: null },
      },
      1,
    );
    expect(e.assistApiId).toBeNull();
    expect(e.teamApiId).toBe(2281);
  });
});

describe('parseLineup', () => {
  it('titulares primero y luego suplentes, con su orden', () => {
    const l = parseLineup({
      team: { id: 2281, name: 'Toluca' },
      coach: { id: 2251, name: 'A. Mohamed' },
      formation: '4-2-3-1',
      startXI: [
        { player: { id: 1, name: 'A', number: 22, pos: 'G', grid: '1:1' } },
        { player: { id: 2, name: 'B', number: 4, pos: 'D', grid: '2:1' } },
      ],
      substitutes: [
        { player: { id: 3, name: 'C', number: 12, pos: 'G', grid: null } },
      ],
    });
    expect(l.formation).toBe('4-2-3-1');
    expect(l.coachName).toBe('A. Mohamed');
    expect(
      l.players.map((p) => [p.playerName, p.isStarter, p.sortOrder]),
    ).toEqual([
      ['A', true, 0],
      ['B', true, 1],
      ['C', false, 2],
    ]);
  });
});
