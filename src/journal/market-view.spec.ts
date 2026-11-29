import type { MatchFacts } from '../predictions/markets/market-grading';
import { type CaptureRow, buildMarketViews } from './market-view';

const KICKOFF = new Date('2026-11-29T20:00:00Z');

function row(over: Partial<CaptureRow>): CaptureRow {
  return {
    market: 'corners_home',
    line: '4.5',
    side: 'over',
    probability: 0.6,
    expected: 5.1,
    modelVersion: 'mk1-crn-team',
    isFavorite: true,
    capturedAt: new Date('2026-11-29T12:00:00Z'),
    actual: null,
    hit: null,
    logLoss: null,
    brier: null,
    gradedAt: null,
    ...over,
  };
}
const pair = (p: Partial<CaptureRow> = {}) => [
  row(p),
  row({ ...p, side: 'under', probability: 0.4, isFavorite: false }),
];

const finished: MatchFacts = {
  statusShort: 'FT',
  fulltime: { home: 1, away: 0 },
  halftime: { home: 0, away: 0 },
  stats: null,
};

describe('buildMarketViews', () => {
  it('sin estadísticas: pendiente con su motivo, sin resultado', () => {
    const [v] = buildMarketViews(pair(), KICKOFF, finished);
    expect(v).toMatchObject({
      market: 'corners_home',
      label: 'Córners del local',
      status: 'pending',
      pendingReason: 'missing_stats',
      actual: null,
      favoriteSide: 'over',
      favoriteHit: null,
    });
    expect(v.pendingMessage).toMatch(/enrichment/);
    expect(v.sides.map((s) => s.label)).toEqual(['Más de 4.5', 'Menos de 4.5']);
  });

  it('con estadísticas pero sin calificar todavía: la calcula al vuelo', () => {
    const facts: MatchFacts = {
      ...finished,
      stats: {
        corners: { home: 3, away: 7 },
        shotsOnTarget: { home: 1, away: 1 },
        cards: { home: 1, away: 1 },
      },
    };
    const [v] = buildMarketViews(pair(), KICKOFF, facts);
    expect(v).toMatchObject({
      status: 'graded',
      actual: '3',
      favoriteHit: false,
    });
    expect(v.sides[1]).toMatchObject({ side: 'under', hit: true });
  });

  it('usa la calificación guardada y solo la última captura antes del inicio', () => {
    const graded = {
      gradedAt: new Date('2026-11-29T23:00:00Z'),
      actual: '6',
    };
    const rows = [
      ...pair({
        capturedAt: new Date('2026-11-28T12:00:00Z'),
        probability: 0.5,
      }),
      row({ ...graded, hit: true, logLoss: 0.51, brier: 0.16 }),
      row({
        ...graded,
        side: 'under',
        probability: 0.4,
        isFavorite: false,
        hit: false,
        logLoss: 0.51,
        brier: 0.16,
      }),
      // Hecha después del inicio: nunca cuenta.
      ...pair({ capturedAt: new Date('2026-11-29T20:30:00Z') }),
    ];
    const [v] = buildMarketViews(rows, KICKOFF, finished);
    expect(v).toMatchObject({
      status: 'graded',
      actual: '6',
      favoriteHit: true,
      capturedAt: '2026-11-29T12:00:00.000Z',
      earlierCaptures: 1,
    });
    expect(v.sides[0]).toMatchObject({ hit: true, logLoss: 0.51, brier: 0.16 });
  });

  it('partido por jugar: pendiente "upcoming"', () => {
    const [v] = buildMarketViews(pair(), KICKOFF, {
      ...finished,
      statusShort: 'NS',
    });
    expect(v.pendingReason).toBe('upcoming');
  });
});
