import { roundPhase, seasonLabel } from './season-label';
import { describeStatus } from './fixture-status';

describe('seasonLabel', () => {
  it('ligas europeas: 2026/27', () => {
    expect(seasonLabel(39, 2026)).toBe('2026/27');
    expect(seasonLabel(140, 2099)).toBe('2099/00');
  });

  it('Liga MX con solo Apertura (temporada en curso)', () => {
    expect(
      seasonLabel(262, 2026, ['Apertura', 'Apertura', 'Quarter-finals']),
    ).toBe('Apertura 2026');
  });

  it('Liga MX con Apertura y Clausura', () => {
    expect(seasonLabel(262, 2025, ['Apertura', 'Clausura'])).toBe(
      'Apertura 2025 / Clausura 2026',
    );
  });

  it('roundPhase toma la primera parte de la ronda', () => {
    expect(roundPhase('Clausura - 12')).toBe('Clausura');
    expect(roundPhase('Quarter-finals')).toBe('Quarter-finals');
  });
});

describe('describeStatus', () => {
  it.each([
    ['NS', 'scheduled', 'Por jugar'],
    ['2H', 'live', 'En juego · 2º tiempo'],
    ['FT', 'finished', 'Terminado'],
    ['PEN', 'finished', 'Terminado (penales)'],
    ['ABD', 'suspended', 'Suspendido'],
    ['AWD', 'awarded', 'Adjudicado por la mesa'],
    ['PST', 'postponed', 'Aplazado'],
  ])('%s → %s', (code, state, label) => {
    expect(describeStatus(code)).toEqual({ code, state, label });
  });
});
