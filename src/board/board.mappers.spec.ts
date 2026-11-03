import { shortName } from './board.mappers';

describe('shortName', () => {
  it.each([
    ['Club America', 'AME'],
    ['U.N.A.M. - Pumas', 'PUM'],
    ['Atlas', 'ATL'],
    ['Club Leon', 'LEO'],
    ['Mazatlán', 'MAZ'],
  ])('Liga MX: %s → %s', (name, expected) => {
    expect(shortName(name)).toBe(expected);
  });

  it.each([
    ['Manchester City', 'MCI'],
    ['Manchester United', 'MUN'],
    ['Real Madrid', 'MAD'],
    ['Real Sociedad', 'SOC'],
    ['Borussia Dortmund', 'DOR'],
    ['Borussia Mönchengladbach', 'MON'],
    ['1. FC Köln', 'KOL'],
    ['VfL Bochum', 'BOC'],
    ['AC Milan', 'MIL'],
    ['Paris Saint Germain', 'PSG'],
    ['Liverpool', 'LIV'],
  ])('Europa: %s → %s', (name, expected) => {
    expect(shortName(name)).toBe(expected);
  });

  it('no deja vacío un nombre que solo es prefijo', () => {
    expect(shortName('Real')).toBe('REA');
  });
});
