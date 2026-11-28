import { ODDS_TEAM_ALIASES } from './odds.catalog';
import {
  FixtureCandidate,
  LeagueTeam,
  matchEvent,
  normalizeTeamName,
  resolveTeam,
} from './team-matching';

const team = (id: number, apiFootballId: number, name: string): LeagueTeam => ({
  id,
  apiFootballId,
  name,
});

// Nombres reales de API-Football (ids de API-Football reales).
const LIGA_MX = [
  team(1, 2287, 'Club America'),
  team(2, 2278, 'Guadalajara Chivas'),
  team(3, 2289, 'Leon'),
  team(4, 2292, 'CF Pachuca'),
  team(5, 2295, 'Cruz Azul'),
];
const LA_LIGA = [
  team(10, 542, 'Alaves'),
  team(11, 530, 'Atletico Madrid'),
  team(12, 531, 'Athletic Club'),
];
const BUNDES = [
  team(20, 157, 'Bayern München'),
  team(21, 163, 'Borussia Mönchengladbach'),
];

describe('normalizeTeamName', () => {
  it('quita acentos, signos y mayúsculas', () => {
    expect(normalizeTeamName('Atlético Madrid')).toBe('atletico madrid');
    expect(normalizeTeamName('U.N.A.M. - Pumas')).toBe('u n a m pumas');
    expect(normalizeTeamName('Borussia Mönchengladbach')).toBe(
      'borussia monchengladbach',
    );
  });
});

describe('resolveTeam', () => {
  it('empareja nombres que solo difieren en acentos, sin equivalencia', () => {
    expect(resolveTeam('Alavés', LA_LIGA, {})?.id).toBe(10);
    expect(resolveTeam('Atlético Madrid', LA_LIGA, {})?.id).toBe(11);
    expect(resolveTeam('León', LIGA_MX, {})?.id).toBe(3);
    expect(resolveTeam('Borussia Monchengladbach', BUNDES, {})?.id).toBe(21);
  });

  it('usa la tabla de equivalencias de la liga', () => {
    const aliases = ODDS_TEAM_ALIASES[262];
    expect(resolveTeam('América', LIGA_MX, aliases)?.id).toBe(1);
    expect(resolveTeam('Guadalajara', LIGA_MX, aliases)?.id).toBe(2);
    expect(resolveTeam('Pachuca', LIGA_MX, aliases)?.id).toBe(4);
    expect(
      resolveTeam('Bayern Munich', BUNDES, ODDS_TEAM_ALIASES[78])?.id,
    ).toBe(20);
    expect(
      resolveTeam('Athletic Bilbao', LA_LIGA, ODDS_TEAM_ALIASES[140])?.id,
    ).toBe(12);
  });

  it('no adivina: un nombre parecido sin equivalencia no empareja', () => {
    expect(resolveTeam('America', LIGA_MX, {})).toBeNull();
    expect(resolveTeam('Chivas', LIGA_MX, {})).toBeNull();
    expect(resolveTeam('Bayern', BUNDES, {})).toBeNull();
  });

  it('una equivalencia hacia un equipo que no está en la liga no empareja', () => {
    expect(resolveTeam('Ghost FC', LIGA_MX, { 'Ghost FC': 99999 })).toBeNull();
  });

  it('la equivalencia manda sobre el nombre normalizado', () => {
    const teams = [team(1, 100, 'Inter'), team(2, 200, 'Inter Milan')];
    expect(resolveTeam('Inter Milan', teams, { 'Inter Milan': 100 })?.id).toBe(
      1,
    );
  });

  it('si el nombre normalizado coincide con dos equipos, no elige', () => {
    const teams = [team(1, 100, 'Atlético'), team(2, 200, 'Atletico')];
    expect(resolveTeam('ATLETICO', teams, {})).toBeNull();
  });
});

describe('matchEvent', () => {
  const kickoff = new Date('2026-11-29T01:00:00Z');
  const fixtures: FixtureCandidate[] = [
    { id: 500, homeTeamId: 2, awayTeamId: 4, kickoffAt: kickoff },
    // Vuelta: mismos equipos, invertidos, tres días después.
    {
      id: 501,
      homeTeamId: 4,
      awayTeamId: 2,
      kickoffAt: new Date('2026-12-02T03:00:00Z'),
    },
    { id: 502, homeTeamId: 5, awayTeamId: 3, kickoffAt: kickoff },
  ];
  const aliases = ODDS_TEAM_ALIASES[262];
  const event = (home: string, away: string, commence: string) => ({
    id: 'ev1',
    home_team: home,
    away_team: away,
    commence_time: commence,
  });

  it('empareja por equipos y hora exacta', () => {
    const m = matchEvent(
      event('Guadalajara', 'Pachuca', '2026-11-29T01:00:00Z'),
      LIGA_MX,
      aliases,
      fixtures,
      6,
    );
    expect(m).toEqual({
      status: 'matched',
      fixture: fixtures[0],
      diffMinutes: 0,
    });
  });

  it('tolera una diferencia de hora dentro del margen', () => {
    const m = matchEvent(
      event('Guadalajara', 'Pachuca', '2026-11-29T03:30:00Z'),
      LIGA_MX,
      aliases,
      fixtures,
      6,
    );
    expect(m.status).toBe('matched');
    if (m.status === 'matched') {
      expect(m.fixture.id).toBe(500);
      expect(m.diffMinutes).toBe(150);
    }
  });

  it('fuera de la tolerancia no empareja', () => {
    const m = matchEvent(
      event('Guadalajara', 'Pachuca', '2026-11-29T08:00:00Z'),
      LIGA_MX,
      aliases,
      fixtures,
      6,
    );
    expect(m.status).toBe('no_fixture');
  });

  it('distingue ida y vuelta por local y visitante', () => {
    const m = matchEvent(
      event('Pachuca', 'Guadalajara', '2026-12-02T03:00:00Z'),
      LIGA_MX,
      aliases,
      fixtures,
      6,
    );
    expect(m.status === 'matched' && m.fixture.id).toBe(501);
  });

  it('con local y visitante invertidos a la misma hora no empareja', () => {
    const m = matchEvent(
      event('Pachuca', 'Guadalajara', '2026-11-29T01:00:00Z'),
      LIGA_MX,
      aliases,
      fixtures,
      6,
    );
    expect(m.status).toBe('no_fixture');
  });

  it('reporta los equipos sin equivalencia', () => {
    const m = matchEvent(
      event('Chivas', 'Tuzos', '2026-11-29T01:00:00Z'),
      LIGA_MX,
      aliases,
      fixtures,
      6,
    );
    expect(m).toEqual({
      status: 'unknown_team',
      unknownTeams: ['Chivas', 'Tuzos'],
    });
  });

  it('si hay dos candidatos en la tolerancia, toma el más cercano', () => {
    const two: FixtureCandidate[] = [
      {
        id: 1,
        homeTeamId: 5,
        awayTeamId: 3,
        kickoffAt: new Date('2026-11-29T00:00:00Z'),
      },
      {
        id: 2,
        homeTeamId: 5,
        awayTeamId: 3,
        kickoffAt: new Date('2026-11-29T04:00:00Z'),
      },
    ];
    const m = matchEvent(
      event('Cruz Azul', 'León', '2026-11-29T03:00:00Z'),
      LIGA_MX,
      aliases,
      two,
      6,
    );
    expect(m.status === 'matched' && m.fixture.id).toBe(2);
  });
});
