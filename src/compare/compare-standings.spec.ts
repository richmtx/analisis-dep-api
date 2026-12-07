import type {
  StandingsGroup,
  StandingsRow,
} from '../standings/standings-parser';
import { normalizeTeamName, standingFor } from './compare-standings';

const rec = {
  played: 17,
  win: 8,
  draw: 4,
  lose: 5,
  goalsFor: 25,
  goalsAgainst: 20,
};
const row = (rank: number, teamApiId: number | null, teamName: string) =>
  ({
    rank,
    teamApiId,
    teamName,
    points: 28,
    goalsDiff: 5,
    form: null,
    description: null,
    all: rec,
    home: rec,
    away: rec,
  }) as unknown as StandingsRow;

const APERTURA: StandingsGroup = {
  name: 'Liga MX: Apertura',
  rows: [
    row(1, 2278, 'Guadalajara Chivas'),
    row(7, null, 'Club Leon'),
    row(2, 2295, 'Cruz Azul'),
  ],
};

describe('standingFor', () => {
  it('encuentra al equipo por id de API-Football', () => {
    expect(
      standingFor([APERTURA], 'Apertura - 17', {
        apiFootballId: 2295,
        name: 'Cruz Azul',
      })?.row.rank,
    ).toBe(2);
  });

  it('si la fila viene sin id, la encuentra por nombre ("Club Leon" = "Leon")', () => {
    expect(normalizeTeamName('Club León')).toBe('leon');
    expect(
      standingFor([APERTURA], 'Apertura - 17', {
        apiFootballId: 2289,
        name: 'Leon',
      })?.row.rank,
    ).toBe(7);
  });

  it('no confunde un equipo con otra fila que sí tiene id', () => {
    expect(
      standingFor([APERTURA], '', { apiFootballId: 1, name: 'Cruz Azul' }),
    ).toBeNull();
  });

  it('con Apertura y Clausura, el grupo de la fase de la ronda', () => {
    const clausura = { ...APERTURA, name: 'Liga MX: Clausura' };
    const team = { apiFootballId: 2295, name: 'Cruz Azul' };
    expect(
      standingFor([APERTURA, clausura], 'Apertura - 3', team)?.group.name,
    ).toBe('Liga MX: Apertura');
    expect(
      standingFor([APERTURA, clausura], 'Clausura - 3', team)?.group.name,
    ).toBe('Liga MX: Clausura');
    expect(standingFor([APERTURA, clausura], '', team)?.group.name).toBe(
      'Liga MX: Clausura',
    );
  });
});
