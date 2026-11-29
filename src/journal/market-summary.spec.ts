import {
  GradedSide,
  MIN_MARKET_CASES,
  calibrationBins,
  emptySummaryItem,
  matchResultSides,
  summarizeMarkets,
} from './market-summary';
import { gradeSide } from '../predictions/markets/market-grading';

/** Los dos lados de una línea over/under de un partido. */
function line(
  fixtureId: number,
  pOver: number,
  overHappened: boolean,
  league = 39,
  market = 'corners_home',
  lineValue = '4.5',
): GradedSide[] {
  return [
    {
      league,
      market,
      line: lineValue,
      fixtureId,
      probability: pOver,
      isFavorite: pOver >= 0.5,
      ...gradeSide(pOver, overHappened),
    },
    {
      league,
      market,
      line: lineValue,
      fixtureId,
      probability: 1 - pOver,
      isFavorite: pOver < 0.5,
      ...gradeSide(1 - pOver, !overHappened),
    },
  ];
}

describe('summarizeMarkets', () => {
  it('cuenta partidos, acierto del lado más probable, log loss y Brier', () => {
    const rows = [
      ...line(1, 0.7, true), // favorito over, se cumple
      ...line(2, 0.6, false), // favorito over, falla
      ...line(3, 0.2, false), // favorito under, se cumple
    ];
    const [item] = summarizeMarkets(rows);
    expect(item).toMatchObject({
      league: { id: 39, name: 'Premier League' },
      market: 'corners_home',
      label: 'Córners del local',
      line: '4.5',
      predictions: 3,
      favoriteHits: 2,
      lowSample: true,
    });
    expect(item.favoriteAccuracy).toBeCloseTo(2 / 3, 12);
    // El promedio por lado es el log loss binario de cada partido.
    const ll = (-Math.log(0.7) - Math.log(0.4) - Math.log(0.8)) / 3;
    expect(item.logLoss).toBeCloseTo(ll, 12);
    expect(item.brier).toBeCloseTo((0.09 + 0.36 + 0.04) / 3, 12);
  });

  it('separa por liga, mercado y línea, en el orden del catálogo', () => {
    const rows = [
      ...line(1, 0.5, true, 135, 'cards_total', '3.5'),
      ...line(2, 0.5, true, 39, 'corners_home', '5.5'),
      ...line(3, 0.5, true, 39, 'corners_home', '3.5'),
      ...line(4, 0.5, true, 262, 'goals_total', '2.5'),
    ];
    expect(
      summarizeMarkets(rows).map((i) => `${i.league.id}:${i.market}:${i.line}`),
    ).toEqual([
      '262:goals_total:2.5',
      '39:corners_home:3.5',
      '39:corners_home:5.5',
      '135:cards_total:3.5',
    ]);
  });

  it(`avisa cuando hay menos de ${MIN_MARKET_CASES} casos`, () => {
    const few = summarizeMarkets(line(1, 0.6, true))[0];
    expect(few.lowSample).toBe(true);
    expect(few.warning).toMatch(/Solo hay 1 predicción calificada/);
    const many = summarizeMarkets(
      Array.from({ length: MIN_MARKET_CASES }, (_, i) =>
        line(i + 1, 0.6, i % 2 === 0),
      ).flat(),
    )[0];
    expect(many.predictions).toBe(MIN_MARKET_CASES);
    expect(many.lowSample).toBe(false);
    expect(many.warning).toBeNull();
  });

  it('un mercado sin calificar todavía', () => {
    const e = emptySummaryItem(61, 'cards_total', '4.5');
    expect(e).toMatchObject({
      predictions: 0,
      favoriteAccuracy: null,
      logLoss: null,
      lowSample: true,
    });
    expect(e.calibration.every((b) => b.cases === 0)).toBe(true);
  });
});

describe('calibrationBins', () => {
  it('rangos de 10 % con probabilidad media y frecuencia real', () => {
    const bins = calibrationBins([
      { probability: 0.05, hit: false },
      { probability: 0.62, hit: true },
      { probability: 0.68, hit: false },
      { probability: 1, hit: true }, // el 100 % cae en el último rango
    ]);
    expect(bins).toHaveLength(10);
    expect(bins[0]).toMatchObject({ range: '0–10 %', cases: 1, observed: 0 });
    expect(bins[6].cases).toBe(2);
    expect(bins[6].predicted).toBeCloseTo(0.65, 12);
    expect(bins[6].observed).toBeCloseTo(0.5, 12);
    expect(bins[9]).toMatchObject({ range: '90–100 %', cases: 1, observed: 1 });
    expect(bins[3]).toMatchObject({
      cases: 0,
      predicted: null,
      observed: null,
    });
  });
});

describe('matchResultSides', () => {
  it('el 1X2 previo como tres lados calificados', () => {
    const s = matchResultSides(
      39,
      7,
      { home: 0.5, draw: 0.3, away: 0.2 },
      'draw',
    );
    expect(s.map((x) => [x.probability, x.isFavorite, x.hit])).toEqual([
      [0.5, true, false],
      [0.3, false, true],
      [0.2, false, false],
    ]);
    expect(s[1].logLoss).toBeCloseTo(-Math.log(0.3), 12);
  });
});
