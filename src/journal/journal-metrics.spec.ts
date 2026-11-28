import {
  LOG_LOSS_EPSILON,
  Probs,
  SummaryInput,
  brierScore,
  comparisonSnapshot,
  favorite,
  isPreMatchForecast,
  logLoss,
  metricsGroup,
  outcomeFromScore,
  selectPreMatchForecasts,
  summarize,
} from './journal-metrics';

const p = (home: number, draw: number, away: number): Probs => ({
  home,
  draw,
  away,
});

describe('logLoss', () => {
  it('es −ln de la probabilidad del resultado', () => {
    expect(logLoss(p(0.5, 0.3, 0.2), 'home')).toBeCloseTo(-Math.log(0.5), 12);
    expect(logLoss(p(0.5, 0.3, 0.2), 'away')).toBeCloseTo(1.6094379, 6);
  });

  it('un pronóstico uniforme da ln 3', () => {
    expect(logLoss(p(1 / 3, 1 / 3, 1 / 3), 'draw')).toBeCloseTo(
      Math.log(3),
      12,
    );
  });

  it('acotado cuando la probabilidad es 0', () => {
    expect(logLoss(p(1, 0, 0), 'draw')).toBeCloseTo(
      -Math.log(LOG_LOSS_EPSILON),
    );
    expect(Number.isFinite(logLoss(p(1, 0, 0), 'draw'))).toBe(true);
  });

  it('certeza acertada da 0', () => {
    expect(logLoss(p(1, 0, 0), 'home')).toBeCloseTo(0, 12);
  });
});

describe('brierScore (multiclase, 0 a 2)', () => {
  it('suma de cuadrados contra el resultado', () => {
    // (0.5−1)² + 0.3² + 0.2² = 0.25 + 0.09 + 0.04
    expect(brierScore(p(0.5, 0.3, 0.2), 'home')).toBeCloseTo(0.38, 12);
    // 0.5² + 0.3² + (0.2−1)² = 0.25 + 0.09 + 0.64
    expect(brierScore(p(0.5, 0.3, 0.2), 'away')).toBeCloseTo(0.98, 12);
  });

  it('extremos: acierto seguro 0, error seguro 2, uniforme 2/3', () => {
    expect(brierScore(p(1, 0, 0), 'home')).toBe(0);
    expect(brierScore(p(1, 0, 0), 'away')).toBe(2);
    expect(brierScore(p(1 / 3, 1 / 3, 1 / 3), 'draw')).toBeCloseTo(2 / 3, 12);
  });
});

describe('outcomeFromScore y favorite', () => {
  it('resultado al 90', () => {
    expect(outcomeFromScore(2, 1)).toBe('home');
    expect(outcomeFromScore(0, 0)).toBe('draw');
    expect(outcomeFromScore(1, 3)).toBe('away');
    expect(outcomeFromScore(null, 1)).toBeNull();
  });

  it('favorito es el de mayor probabilidad', () => {
    expect(favorite(p(0.2, 0.3, 0.5))).toBe('away');
    expect(favorite(p(0.3, 0.4, 0.3))).toBe('draw');
  });
});

describe('isPreMatchForecast / selectPreMatchForecasts', () => {
  const kickoff = new Date('2026-11-29T12:00:00Z');
  const at = (iso: string) => ({
    computedAt: new Date(iso),
    kickoffAt: kickoff,
  });

  it('acepta solo los hechos antes del inicio', () => {
    expect(isPreMatchForecast(new Date('2026-11-29T11:59:59Z'), kickoff)).toBe(
      true,
    );
    expect(isPreMatchForecast(kickoff, kickoff)).toBe(false);
    expect(isPreMatchForecast(new Date('2026-11-29T12:30:00Z'), kickoff)).toBe(
      false,
    );
  });

  it('excluye los pronósticos hechos en el inicio o después', () => {
    const rows = [
      at('2026-11-28T10:00:00Z'), // un día antes
      at('2026-11-29T12:00:00Z'), // justo al inicio
      at('2026-11-29T12:45:00Z'), // en juego
      at('2026-11-30T09:00:00Z'), // después del partido
    ];
    expect(selectPreMatchForecasts(rows)).toEqual([rows[0]]);
  });

  it('si el partido se adelantó y el pronóstico quedó después del nuevo inicio, no cuenta', () => {
    const moved = {
      computedAt: new Date('2026-11-29T10:00:00Z'),
      kickoffAt: new Date('2026-11-29T09:00:00Z'),
    };
    expect(selectPreMatchForecasts([moved])).toEqual([]);
  });
});

describe('metricsGroup', () => {
  it('terminados cuentan; suspendidos y adjudicados no', () => {
    expect(metricsGroup('FT', 'home')).toBe('finished');
    expect(metricsGroup('AET', 'draw')).toBe('finished');
    expect(metricsGroup('PEN', 'draw')).toBe('finished');
    expect(metricsGroup('ABD', null)).toBe('excluded');
    expect(metricsGroup('AWD', 'home')).toBe('excluded');
    expect(metricsGroup('WO', 'home')).toBe('excluded');
    expect(metricsGroup('CANC', null)).toBe('excluded');
  });

  it('sin empezar, en juego o aplazados quedan pendientes', () => {
    for (const s of ['NS', 'TBD', '1H', 'HT', 'PST']) {
      expect(metricsGroup(s, null)).toBe('pending');
    }
  });

  it('terminado sin marcador al 90 no cuenta', () => {
    expect(metricsGroup('FT', null)).toBe('excluded');
  });
});

describe('summarize', () => {
  const row = (
    model: Probs,
    market: Probs | null,
    outcome: SummaryInput['outcome'],
    group: SummaryInput['group'] = 'finished',
  ): SummaryInput => ({ model, market, outcome, group });

  const entries: SummaryInput[] = [
    row(p(0.5, 0.3, 0.2), p(0.6, 0.25, 0.15), 'home'),
    row(p(0.2, 0.3, 0.5), p(0.3, 0.3, 0.4), 'draw'),
    // Terminado sin mercado: cuenta para el modelo, no para la comparación.
    row(p(0.4, 0.3, 0.3), null, 'away'),
    row(p(0.4, 0.3, 0.3), p(0.4, 0.3, 0.3), null, 'pending'),
    // Adjudicado por la mesa: aunque tenga "resultado", no cuenta.
    row(p(0.9, 0.05, 0.05), p(0.9, 0.05, 0.05), 'away', 'excluded'),
  ];
  const s = summarize(entries);

  it('cuenta pronosticados, terminados, pendientes y excluidos', () => {
    expect(s.forecasts).toBe(5);
    expect(s.finished).toBe(3);
    expect(s.pending).toBe(1);
    expect(s.excluded).toBe(1);
  });

  it('modelo sobre todos los terminados', () => {
    expect(s.model.matches).toBe(3);
    expect(s.model.logLoss).toBeCloseTo(
      (-Math.log(0.5) - Math.log(0.3) - Math.log(0.3)) / 3,
      12,
    );
    // favorito acertado solo en el primero (home)
    expect(s.model.favoriteHits).toBe(1);
  });

  it('comparación solo con los terminados que tienen ambos', () => {
    const c = s.comparison;
    expect(c.matches).toBe(2);
    expect(c.model.logLoss).toBeCloseTo(
      (-Math.log(0.5) - Math.log(0.3)) / 2,
      12,
    );
    expect(c.market.logLoss).toBeCloseTo(
      (-Math.log(0.6) - Math.log(0.3)) / 2,
      12,
    );
    expect(c.model.brier).toBeCloseTo((0.38 + (0.04 + 0.49 + 0.25)) / 2, 12);
    expect(c.market.brier).toBeCloseTo(
      (0.16 + 0.0625 + 0.0225 + (0.09 + 0.49 + 0.16)) / 2,
      12,
    );
    expect(c.difference.logLoss).toBeCloseTo(
      c.model.logLoss! - c.market.logLoss!,
      12,
    );
    expect(c.difference.brier).toBeCloseTo(
      c.model.brier! - c.market.brier!,
      12,
    );
    expect(c.model.favoriteAccuracy).toBe(0.5);
    expect(c.market.favoriteAccuracy).toBe(0.5);
    expect(c.difference.favoriteAccuracy).toBe(0);
  });

  it('avisa con menos de 100 terminados', () => {
    expect(s.warning).toContain('3 partidos terminados');
    expect(s.warning).toContain('100');
  });

  it('sin avisos con 100 o más', () => {
    const many = Array.from({ length: 100 }, () =>
      row(p(0.5, 0.3, 0.2), p(0.5, 0.3, 0.2), 'home'),
    );
    expect(summarize(many).warning).toBeNull();
  });

  it('sin terminados: métricas en null', () => {
    const empty = summarize([row(p(0.4, 0.3, 0.3), null, null, 'pending')]);
    expect(empty.model.logLoss).toBeNull();
    expect(empty.comparison.matches).toBe(0);
    expect(empty.comparison.difference.logLoss).toBeNull();
    expect(empty.warning).toContain('0 partidos terminados');
  });
});

describe('comparisonSnapshot (mercado para comparar)', () => {
  const kickoff = new Date('2026-11-29T15:00:00Z');
  const forecastAt = new Date('2026-11-28T01:00:00Z');
  const snap = (id: number, iso: string) => ({
    id,
    capturedAt: new Date(iso),
  });

  it('usa la última captura antes del inicio aunque sea posterior al pronóstico', () => {
    const snaps = [
      snap(1, '2026-11-27T11:00:00Z'), // antes del pronóstico
      snap(2, '2026-11-28T11:00:00Z'), // después del pronóstico
      snap(3, '2026-11-29T11:00:00Z'), // después del pronóstico, antes del inicio
    ];
    const chosen = comparisonSnapshot(snaps, kickoff);
    expect(chosen?.id).toBe(3);
    expect(chosen!.capturedAt.getTime()).toBeGreaterThan(forecastAt.getTime());
  });

  it('un pronóstico sin captura previa sí tiene mercado si hubo una antes del inicio', () => {
    expect(
      comparisonSnapshot([snap(7, '2026-11-28T01:27:40Z')], kickoff)?.id,
    ).toBe(7);
  });

  it('nunca usa una captura hecha al inicio o después', () => {
    const snaps = [
      snap(1, '2026-11-28T11:00:00Z'),
      snap(2, '2026-11-29T15:00:00Z'), // justo al inicio
      snap(3, '2026-11-29T15:30:00Z'), // en juego
      snap(4, '2026-11-30T11:00:00Z'), // después del partido
    ];
    expect(comparisonSnapshot(snaps, kickoff)?.id).toBe(1);
    expect(comparisonSnapshot(snaps.slice(1), kickoff)).toBeNull();
  });

  it('sin capturas, sin mercado', () => {
    expect(comparisonSnapshot([], kickoff)).toBeNull();
  });

  it('no depende del orden', () => {
    const snaps = [
      snap(3, '2026-11-29T11:00:00Z'),
      snap(1, '2026-11-27T11:00:00Z'),
      snap(2, '2026-11-28T11:00:00Z'),
    ];
    expect(comparisonSnapshot(snaps, kickoff)?.id).toBe(3);
  });
});
