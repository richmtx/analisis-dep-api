import type { Probs } from '../journal/journal-metrics';
import {
  DISAGREEMENT_GROUPS,
  type LiveMatch,
  calibration,
  calibrationBin,
  disagreement,
  disagreementGroupOf,
  disagreementPoints,
  liveBlock,
  mexicoWeekStart,
  weeklySeries,
} from './performance-live';

const P = (home: number, draw: number, away: number): Probs => ({
  home,
  draw,
  away,
});

function match(over: Partial<LiveMatch> = {}): LiveMatch {
  return {
    leagueId: 262,
    kickoffAt: new Date('2026-11-20T02:00:00Z'),
    model: P(0.5, 0.3, 0.2),
    market: P(0.45, 0.3, 0.25),
    outcome: 'home',
    ...over,
  };
}

describe('fórmulas (iguales al histórico)', () => {
  it('log loss natural y Brier sobre las tres opciones', () => {
    const b = liveBlock([
      match({ model: P(1 / 3, 1 / 3, 1 / 3), market: P(0.6, 0.25, 0.15) }),
    ]);
    expect(b.model.logLoss).toBeCloseTo(Math.log(3), 12);
    expect(b.model.brier).toBeCloseTo(2 / 3, 12);
    // mercado: −ln 0.6 y (0.4² + 0.25² + 0.15²)
    expect(b.market.logLoss).toBeCloseTo(-Math.log(0.6), 12);
    expect(b.market.brier).toBeCloseTo(0.16 + 0.0625 + 0.0225, 12);
    expect(b.difference.logLoss).toBeCloseTo(Math.log(3) + Math.log(0.6), 12);
  });

  it('recorta p = 0 a 1e-15 como np.clip', () => {
    const b = liveBlock([match({ model: P(0, 0.5, 0.5), market: null })]);
    expect(b.modelAllMatches.logLoss).toBeCloseTo(-Math.log(1e-15), 9);
  });

  it('los partidos sin momio se cuentan aparte y no entran en la comparación', () => {
    const b = liveBlock([
      match(),
      match({ market: null, outcome: 'away' }),
      match({ market: null }),
    ]);
    expect(b.graded).toBe(3);
    expect(b.withMarket).toBe(1);
    expect(b.withoutMarket).toBe(2);
    expect(b.model.matches).toBe(1);
    expect(b.market.matches).toBe(1);
    expect(b.modelAllMatches.matches).toBe(3);
  });

  it('lowSample con menos de 30 partidos con momio', () => {
    const few = liveBlock(Array.from({ length: 29 }, () => match()));
    expect(few.lowSample).toBe(true);
    expect(few.warning).toContain('29');
    const enough = liveBlock([
      ...Array.from({ length: 30 }, () => match()),
      match({ market: null }),
    ]);
    expect(enough.lowSample).toBe(false);
    expect(enough.warning).toBeNull();
  });
});

describe('desacuerdo', () => {
  it('usa la mayor diferencia en puntos en cualquiera de los tres resultados', () => {
    // ejemplo de historical.definiciones.desacuerdo: 55/25/20 contra 48/27/25 → 7
    expect(disagreementPoints(P(0.55, 0.25, 0.2), P(0.48, 0.27, 0.25))).toBe(7);
  });

  it('bordes [desde, hasta) con el redondeo del histórico', () => {
    // 0.50 − 0.45 = 4.9999… en binario: debe caer en «de 5 a 10»
    expect(
      disagreementGroupOf(
        disagreementPoints(P(0.5, 0.3, 0.2), P(0.45, 0.3, 0.25)),
      ),
    ).toBe('5_a_10');
    expect(disagreementGroupOf(4.99)).toBe('menos_de_5');
    expect(disagreementGroupOf(10)).toBe('10_a_15');
    expect(disagreementGroupOf(15)).toBe('mas_de_15');
    expect(disagreementGroupOf(0)).toBe('menos_de_5');
  });

  it('mismos grupos que el histórico', () => {
    expect(DISAGREEMENT_GROUPS.map((g) => [g.id, g.from, g.to])).toEqual([
      ['menos_de_5', 0, 5],
      ['5_a_10', 5, 10],
      ['10_a_15', 10, 15],
      ['mas_de_15', 15, null],
    ]);
  });

  it('los grupos suman el total de partidos con momio', () => {
    // Pseudoaleatorio determinista para cubrir todos los grupos.
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const norm = (a: number, b: number, c: number) => {
      const s = a + b + c;
      return P(a / s, b / s, c / s);
    };
    const outcomes = ['home', 'draw', 'away'] as const;
    const rows = Array.from({ length: 500 }, (_, i) =>
      match({
        model: norm(rnd(), rnd(), rnd()),
        market: i % 7 === 0 ? null : norm(rnd(), rnd(), rnd()),
        outcome: outcomes[i % 3],
      }),
    );
    const withMarket = rows.filter((r) => r.market).length;
    const d = disagreement(rows);
    expect(d.matches).toBe(withMarket);
    expect(d.groups.reduce((a, g) => a + g.matches, 0)).toBe(withMarket);
    expect(d.groups.every((g) => g.matches > 0)).toBe(true);
    expect(liveBlock(rows).withMarket).toBe(withMarket);
    const fav = d.groups.reduce((a, g) => a + g.differentFavorite.matches, 0);
    expect(fav).toBe(d.differentFavorite.matches);
    const f = d.differentFavorite;
    expect(f.modelRight + f.marketRight + f.neither).toBe(f.matches);
  });

  it('favorito distinto: quién tuvo razón', () => {
    const d = disagreement([
      match({
        model: P(0.5, 0.3, 0.2),
        market: P(0.3, 0.3, 0.4),
        outcome: 'home',
      }),
      match({
        model: P(0.5, 0.3, 0.2),
        market: P(0.3, 0.3, 0.4),
        outcome: 'away',
      }),
      match({
        model: P(0.5, 0.3, 0.2),
        market: P(0.3, 0.3, 0.4),
        outcome: 'draw',
      }),
      match({
        model: P(0.5, 0.3, 0.2),
        market: P(0.5, 0.3, 0.2),
        outcome: 'draw',
      }),
    ]);
    expect(d.differentFavorite).toEqual({
      matches: 3,
      modelRight: 1,
      marketRight: 1,
      neither: 1,
    });
  });
});

describe('semanas en hora de México', () => {
  it('domingo 23:00 en México (lunes 05:00 UTC) es de la semana anterior', () => {
    // 2026-12-07 es lunes. México está en UTC−6 (sin horario de verano desde 2022).
    expect(mexicoWeekStart(new Date('2026-12-07T05:59:00Z'))).toBe(
      '2026-11-30',
    );
    expect(mexicoWeekStart(new Date('2026-12-07T06:00:00Z'))).toBe(
      '2026-12-07',
    );
    expect(mexicoWeekStart(new Date('2026-12-13T23:00:00Z'))).toBe(
      '2026-12-07',
    );
    expect(mexicoWeekStart(new Date('2026-12-14T05:59:59Z'))).toBe(
      '2026-12-07',
    );
  });

  it('serie por semana con acumulado y semanas vacías', () => {
    const w = weeklySeries([
      match({ kickoffAt: new Date('2026-11-23T03:00:00Z') }), // dom 22 nov MX → semana 16 nov
      match({ kickoffAt: new Date('2026-11-23T07:00:00Z'), outcome: 'away' }), // lun 23 nov MX
      match({ kickoffAt: new Date('2026-12-08T01:00:00Z'), market: null }), // lun 7 dic MX
    ]);
    expect(w.map((x) => [x.weekStart, x.weekEnd])).toEqual([
      ['2026-11-16', '2026-11-22'],
      ['2026-11-23', '2026-11-29'],
      ['2026-11-30', '2026-12-06'],
      ['2026-12-07', '2026-12-13'],
    ]);
    expect(w.map((x) => x.week.graded)).toEqual([1, 1, 0, 1]);
    expect(w.map((x) => x.cumulative.graded)).toEqual([1, 2, 2, 3]);
    expect(w.map((x) => x.cumulative.withMarket)).toEqual([1, 2, 2, 2]);
    expect(w[1].week.model.accuracy).toBe(0);
    expect(w[1].cumulative.model.accuracy).toBe(0.5);
    expect(w[2].week.model.logLoss).toBeNull();
  });
});

describe('calibración', () => {
  it('bordes de np.linspace: 0.3 cae en 20–30 % y 1 en 90–100 %', () => {
    expect(calibrationBin(0)).toBe(0);
    expect(calibrationBin(0.1)).toBe(1);
    expect(calibrationBin(0.3)).toBe(2); // 0.3 < 0.30000000000000004
    expect(calibrationBin(0.35)).toBe(3);
    expect(calibrationBin(0.6)).toBe(5); // 0.6 < 0.6000000000000001
    expect(calibrationBin(0.95)).toBe(9);
    expect(calibrationBin(1)).toBe(9);
  });

  it('tres casos por partido con probabilidad media y frecuencia real', () => {
    const c = calibration([
      { p: P(0.55, 0.25, 0.2), outcome: 'home' },
      { p: P(0.52, 0.28, 0.2), outcome: 'away' },
    ]);
    expect(c.reduce((a, b) => a + b.cases, 0)).toBe(6);
    expect(c[5]).toMatchObject({ cases: 2, observedFrequency: 0.5 });
    expect(c[5].meanProbability).toBeCloseTo(0.535, 12);
    expect(c[2]).toMatchObject({ cases: 4, observedFrequency: 0.25 });
    expect(c[9]).toMatchObject({ cases: 0, meanProbability: null });
  });
});
