import type { OddsSnapshot } from '../odds/entities/odds-snapshot.entity';
import type { ModelPrediction } from '../predictions/model-service.types';
import {
  outcomeProbabilities,
  resolveMarket,
  shortName,
} from './board.mappers';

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

describe('resolveMarket', () => {
  const snapshot = {
    id: 9,
    bookmaker: 'pinnacle',
    bookmakers: ['pinnacle'],
    homeProb: 0.5,
    drawProb: 0.3,
    awayProb: 0.2,
    margin: 0.025,
    capturedAt: new Date('2026-11-28T11:00:00Z'),
  } as OddsSnapshot;
  const prediction = {
    dixon_coles: { home: 0.4, draw: 0.3, away: 0.3 },
    market: {
      source: 'pinnacle_closing',
      home: 0.45,
      draw: 0.28,
      away: 0.27,
      margin: 0.02,
      odds: { home: 2.1, draw: 3.4, away: 3.5 },
    },
  } as unknown as ModelPrediction;

  it('temporada actual: usa la captura y dice cuándo se hizo', () => {
    const m = resolveMarket(true, prediction, snapshot);
    expect(m?.probabilities).toEqual({ home: 0.5, draw: 0.3, away: 0.2 });
    expect(m?.source).toEqual({
      kind: 'snapshot',
      bookmaker: 'pinnacle',
      label: 'Pinnacle',
      capturedAt: '2026-11-28T11:00:00.000Z',
      bookmakersCount: 1,
      margin: 0.025,
    });
  });

  it('temporada actual sin captura: sin mercado, aunque el modelo traiga cierre', () => {
    expect(resolveMarket(true, prediction, null)).toBeNull();
  });

  it('promedio: la etiqueta dice cuántas casas', () => {
    const avg = {
      ...snapshot,
      bookmaker: 'average',
      bookmakers: ['a', 'b', 'c'],
    };
    expect(resolveMarket(true, null, avg)?.source.label).toBe(
      'Promedio de 3 casas',
    );
  });

  it('temporada pasada: Pinnacle al cierre del servicio de modelos', () => {
    const m = resolveMarket(false, prediction, snapshot);
    expect(m?.source.kind).toBe('closing');
    expect(m?.source.label).toBe('Pinnacle al cierre');
    expect(m?.source.capturedAt).toBeNull();
    expect(outcomeProbabilities(prediction, m).map((o) => o.market)).toEqual([
      0.45, 0.28, 0.27,
    ]);
  });
});
