import { SUPPORTED_LEAGUE_IDS } from '../football/leagues.catalog';
import {
  EXCLUDED_COMPETITIONS,
  isExcludedCompetition,
  isFriendly,
} from './excluded-competitions';

describe('isExcludedCompetition', () => {
  it.each([
    [937, 'Emirates Cup'],
    [1236, 'Como Cup'],
    [1022, 'Premier League - Summer Series'],
    [1171, 'Coppa Italia Women'],
  ])('excluye %i (%s)', (id, name) => {
    expect(isExcludedCompetition({ id, name })).toBe(true);
  });

  it('se excluye por id aunque cambie el nombre', () => {
    expect(isExcludedCompetition({ id: 937, name: 'Emirates Cup 2027' })).toBe(
      true,
    );
  });

  it('excluye amistosos por nombre', () => {
    expect(isFriendly('Friendlies Clubs')).toBe(true);
    expect(isExcludedCompetition({ id: 667, name: 'Friendlies Clubs' })).toBe(
      true,
    );
    expect(isExcludedCompetition({ id: 10, name: 'Friendlies' })).toBe(true);
  });

  it('deja pasar copas y competiciones continentales', () => {
    for (const [id, name] of [
      [2, 'UEFA Champions League'],
      [45, 'FA Cup'],
      [137, 'Coppa Italia'],
      [772, 'Leagues Cup'],
      [16, 'CONCACAF Champions League'],
    ] as const) {
      expect(isExcludedCompetition({ id, name })).toBe(false);
    }
  });

  it('nunca excluye las seis ligas del catálogo', () => {
    for (const id of SUPPORTED_LEAGUE_IDS) {
      expect(isExcludedCompetition({ id, name: 'Friendlies' })).toBe(false);
    }
  });

  it('la lista no contiene ligas del catálogo', () => {
    expect(
      EXCLUDED_COMPETITIONS.filter((c) =>
        SUPPORTED_LEAGUE_IDS.includes(c.apiFootballId),
      ),
    ).toEqual([]);
  });
});
