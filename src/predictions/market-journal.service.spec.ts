import { readFileSync } from 'fs';
import { join } from 'path';
import type { DataSource, Repository } from 'typeorm';
import type { FixtureTeamStats } from '../enrichment/entities/fixture-team-stats.entity';
import type { Fixture } from '../football/entities/fixture.entity';
import type { PreMatchMarketPrediction } from './entities/pre-match-market-prediction.entity';
import {
  MarketJournalService,
  groupsToCapture,
  sameGroup,
} from './market-journal.service';
import { extractMarketRows } from './markets/market-rows';
import type { ModelPrediction } from './model-service.types';

const v3 = JSON.parse(
  readFileSync(
    join(__dirname, 'markets', '__fixtures__', 'prediction-v3.json'),
    'utf8',
  ),
) as ModelPrediction;

const KICKOFF = new Date('2026-11-30T17:30:00Z');
const FIRST = new Date('2026-11-29T12:00:00Z');
const LATER = new Date('2026-11-29T18:00:00Z');

/** Lo guardado de un grupo, como lo devuelve la consulta de la última captura. */
function saved(market: string, line: string, at: Date, shift = 0) {
  return extractMarketRows(v3)
    .filter((r) => r.market === market && r.line === line)
    .map((r) => ({
      fixtureId: 1,
      market: r.market,
      line: r.line,
      side: r.side,
      probability: r.probability + shift,
      modelVersion: r.modelVersion,
      capturedAt: at,
    }));
}

describe('sameGroup', () => {
  const a = [
    { side: 'over', probability: 0.4, modelVersion: 'v1' },
    { side: 'under', probability: 0.6, modelVersion: 'v1' },
  ];
  it('igual si coinciden lados, probabilidades y versión', () => {
    expect(sameGroup(a, [...a].reverse())).toBe(true);
    expect(sameGroup(a, [{ ...a[0], probability: 0.4 + 1e-12 }, a[1]])).toBe(
      true,
    );
  });
  it('distinto si cambia algo', () => {
    expect(sameGroup(a, [{ ...a[0], probability: 0.41 }, a[1]])).toBe(false);
    expect(sameGroup(a, [{ ...a[0], modelVersion: 'v2' }, a[1]])).toBe(false);
    expect(sameGroup(a, [a[0]])).toBe(false);
    // Marcadores más probables: cambió cuál está en la lista.
    expect(sameGroup(a, [a[0], { ...a[1], side: 'other' }])).toBe(false);
  });
});

describe('groupsToCapture: nunca reemplaza lo guardado', () => {
  const rows = extractMarketRows(v3);
  const goals = (r: { market: string; line: string }) =>
    r.market === 'goals_total' && r.line === '2.5';

  it('sin capturas: guarda todos los grupos', () => {
    expect(groupsToCapture(1, FIRST, rows, new Map())).toHaveLength(
      rows.length,
    );
  });

  it('misma predicción otra vez: no guarda nada', () => {
    const latest = new Map([
      ['1|goals_total|2.5', saved('goals_total', '2.5', FIRST)],
    ]);
    const out = groupsToCapture(1, LATER, rows, latest);
    expect(out.some(goals)).toBe(false);
  });

  it('predicción distinta y posterior: agrega otra captura del grupo', () => {
    const latest = new Map([
      ['1|goals_total|2.5', saved('goals_total', '2.5', FIRST, 0.01)],
    ]);
    const out = groupsToCapture(1, LATER, rows, latest);
    expect(
      out
        .filter(goals)
        .map((r) => r.side)
        .sort(),
    ).toEqual(['over', 'under']);
  });

  it('una predicción más vieja (o del mismo momento) que lo guardado no entra', () => {
    const latest = new Map([
      ['1|goals_total|2.5', saved('goals_total', '2.5', LATER, 0.01)],
    ]);
    expect(groupsToCapture(1, FIRST, rows, latest).some(goals)).toBe(false);
    expect(groupsToCapture(1, LATER, rows, latest).some(goals)).toBe(false);
  });
});

describe('MarketJournalService.capture', () => {
  function setup(latestRows: unknown[] = []) {
    const inserted: Partial<PreMatchMarketPrediction>[][] = [];
    const calls: string[] = [];
    const qb = {
      insert: () => (calls.push('insert'), qb),
      values: (v: Partial<PreMatchMarketPrediction>[]) => (
        inserted.push(v),
        qb
      ),
      orIgnore: () => (calls.push('orIgnore'), qb),
      orUpdate: () => (calls.push('orUpdate'), qb),
      updateEntity: () => qb,
      execute: () => Promise.resolve({ raw: { affectedRows: 1 } }),
    };
    const writes = { update: jest.fn(), save: jest.fn(), upsert: jest.fn() };
    const repo = {
      createQueryBuilder: () => qb,
      ...writes,
    } as unknown as Repository<PreMatchMarketPrediction>;
    const query = jest.fn().mockResolvedValue(latestRows);
    const dataSource = { query } as unknown as DataSource;
    const service = new MarketJournalService(
      repo,
      {} as Repository<Fixture>,
      {} as Repository<FixtureTeamStats>,
      dataSource,
    );
    return { service, inserted, calls, writes, query };
  }
  const fixture = (statusShort = 'NS', kickoffAt = KICKOFF) => ({
    id: 1,
    statusShort,
    kickoffAt,
  });
  const now = new Date('2026-11-29T20:00:00Z');

  it('guarda los mercados de un partido sin empezar con INSERT IGNORE', async () => {
    const { service, inserted, calls, writes } = setup();
    const r = await service.capture(
      [{ fixture: fixture(), prediction: v3, computedAt: FIRST }],
      now,
    );
    expect(r.fixtures).toBe(1);
    expect(inserted.flat()).toHaveLength(68);
    expect(inserted.flat()[0]).toMatchObject({
      fixtureId: 1,
      capturedAt: FIRST,
      kickoffAt: KICKOFF,
    });
    expect(calls).toContain('orIgnore');
    expect(calls).not.toContain('orUpdate');
    expect(writes.update).not.toHaveBeenCalled();
    expect(writes.save).not.toHaveBeenCalled();
    expect(writes.upsert).not.toHaveBeenCalled();
  });

  it('con una captura previa distinta, agrega filas nuevas y no toca las guardadas', async () => {
    const { service, inserted, writes } = setup(
      saved('goals_total', '2.5', FIRST, 0.02),
    );
    await service.capture(
      [{ fixture: fixture(), prediction: v3, computedAt: LATER }],
      now,
    );
    const goals = inserted
      .flat()
      .filter((r) => r.market === 'goals_total' && r.line === '2.5');
    expect(goals).toHaveLength(2);
    expect(goals.every((r) => r.capturedAt === LATER)).toBe(true);
    expect(writes.update).not.toHaveBeenCalled();
  });

  it('no guarda nada de partidos empezados o terminados (sin capturas retroactivas)', async () => {
    const { service, inserted, query } = setup();
    const r = await service.capture(
      [
        { fixture: fixture('1H'), prediction: v3, computedAt: FIRST },
        { fixture: fixture('FT'), prediction: v3, computedAt: FIRST },
        // Sigue en NS pero ya pasó la hora de inicio.
        {
          fixture: fixture('NS', new Date('2026-11-29T19:00:00Z')),
          prediction: v3,
          computedAt: FIRST,
        },
        // Predicción calculada en el inicio o después.
        { fixture: fixture('NS'), prediction: v3, computedAt: KICKOFF },
      ],
      now,
    );
    expect(r).toEqual({ fixtures: 0, groupsCaptured: 0, rowsInserted: 0 });
    expect(inserted).toHaveLength(0);
    expect(query).not.toHaveBeenCalled();
  });
});
