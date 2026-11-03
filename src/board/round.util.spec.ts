import { translateRound } from './round.util';

describe('translateRound', () => {
  it.each([
    ['Apertura - 12', 'Apertura · Jornada 12'],
    ['Clausura - 1', 'Clausura · Jornada 1'],
    ['Apertura - 17', 'Apertura · Jornada 17'],
  ])('jornada regular: %s → %s', (raw, expected) => {
    expect(translateRound(raw)).toBe(expected);
  });

  it.each([
    ['Apertura - Reclasificación', 'Apertura · Reclasificación'],
    ['Clausura - Reclasificacion', 'Clausura · Reclasificación'],
    ['Clausura - Play-offs', 'Clausura · Repechaje'],
    ['Apertura - Quarter-finals', 'Apertura · Cuartos de final'],
    ['Clausura - Semi-finals', 'Clausura · Semifinales'],
    ['Clausura - Final', 'Clausura · Final'],
  ])('liguilla: %s → %s', (raw, expected) => {
    expect(translateRound(raw)).toBe(expected);
  });

  it.each([
    ['Regular Season - 12', 'Jornada 12'],
    ['Regular Season - 1', 'Jornada 1'],
    ['Regular Season - 38', 'Jornada 38'],
    ['Regular Season - 07', 'Jornada 7'],
    ['  regular season -  34 ', 'Jornada 34'],
  ])('ligas europeas: %s → %s', (raw, expected) => {
    expect(translateRound(raw)).toBe(expected);
  });

  it('reconoce las fases sin importar mayúsculas ni espacios de más', () => {
    expect(translateRound('  Apertura -  semi-finals ')).toBe(
      'Apertura · Semifinales',
    );
  });

  it('traduce una fase sin torneo', () => {
    expect(translateRound('Quarter-finals')).toBe('Cuartos de final');
  });

  it('devuelve igual una ronda que no reconoce', () => {
    expect(translateRound('Clausura - Group Stage')).toBe(
      'Clausura - Group Stage',
    );
    expect(translateRound('Supercopa')).toBe('Supercopa');
  });
});
