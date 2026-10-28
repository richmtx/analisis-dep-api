import { FormMatch, recentForm } from './form.util';

const TEAM = 10;
const RIVAL = 8;

/** Partido de TEAM: `home` indica si TEAM es local; los goles son los de TEAM y su rival. */
function match(
  day: string,
  own: number | null,
  rival: number | null,
  { home = true, status = 'FT' }: { home?: boolean; status?: string } = {},
): FormMatch {
  return {
    kickoffAt: new Date(`${day}T02:00:00Z`),
    statusShort: status,
    homeTeamId: home ? TEAM : RIVAL,
    awayTeamId: home ? RIVAL : TEAM,
    fulltimeHome: home ? own : rival,
    fulltimeAway: home ? rival : own,
  };
}

const BEFORE = new Date('2025-05-26T01:00:00Z');

describe('recentForm', () => {
  it('toma los últimos 5 antes del partido, del más antiguo al más reciente', () => {
    const matches = [
      match('2025-04-01', 0, 3), // L, queda fuera por ser el sexto más reciente
      match('2025-04-10', 2, 0), // W
      match('2025-04-20', 1, 1, { home: false }), // D
      match('2025-04-27', 0, 1, { home: false }), // L
      match('2025-05-04', 3, 1), // W
      match('2025-05-11', 2, 2), // D
    ];
    expect(recentForm(TEAM, matches, BEFORE)).toEqual([
      'W',
      'D',
      'L',
      'W',
      'D',
    ]);
  });

  it('no depende del orden de entrada', () => {
    const matches = [
      match('2025-05-11', 1, 0),
      match('2025-04-10', 0, 2),
      match('2025-05-04', 1, 1),
    ];
    expect(recentForm(TEAM, matches, BEFORE)).toEqual(['L', 'D', 'W']);
  });

  it('usa el marcador del tiempo regular: un partido definido en penales es empate', () => {
    const matches = [match('2025-05-11', 1, 1, { status: 'PEN' })];
    expect(recentForm(TEAM, matches, BEFORE)).toEqual(['D']);
  });

  it('un partido que se ganó en tiempo extra cuenta con el marcador de los 90 minutos', () => {
    const matches = [match('2025-05-11', 2, 2, { status: 'AET' })];
    expect(recentForm(TEAM, matches, BEFORE)).toEqual(['D']);
  });

  it('resultado correcto como visitante', () => {
    const matches = [
      match('2025-05-04', 2, 0, { home: false }),
      match('2025-05-11', 0, 1, { home: false }),
    ];
    expect(recentForm(TEAM, matches, BEFORE)).toEqual(['W', 'L']);
  });

  it('ignora el partido mismo y los posteriores', () => {
    const matches = [
      match('2025-05-11', 1, 0),
      { ...match('2025-05-26', 2, 0), kickoffAt: BEFORE },
      match('2025-06-01', 0, 4),
    ];
    expect(recentForm(TEAM, matches, BEFORE)).toEqual(['W']);
  });

  it('ignora partidos no terminados o sin marcador', () => {
    const matches = [
      match('2025-05-01', 1, 0, { status: 'PST' }),
      match('2025-05-04', 1, 0, { status: 'NS' }),
      match('2025-05-08', null, null),
      match('2025-05-11', 0, 0),
    ];
    expect(recentForm(TEAM, matches, BEFORE)).toEqual(['D']);
  });

  it('ignora partidos de otros equipos', () => {
    const other: FormMatch = {
      ...match('2025-05-11', 5, 0),
      homeTeamId: 1,
      awayTeamId: 2,
    };
    expect(recentForm(TEAM, [other], BEFORE)).toEqual([]);
  });

  it('respeta el límite', () => {
    const matches = [match('2025-05-04', 1, 0), match('2025-05-11', 0, 1)];
    expect(recentForm(TEAM, matches, BEFORE, 1)).toEqual(['L']);
  });
});
