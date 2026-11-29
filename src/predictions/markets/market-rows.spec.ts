import { readFileSync } from 'fs';
import { join } from 'path';
import type { ModelPrediction } from '../model-service.types';
import { extractMarketRows, parseLineKey } from './market-rows';

/** Predicción real de Serie A (response_schema_version 3), recortada. */
const v3 = JSON.parse(
  readFileSync(join(__dirname, '__fixtures__', 'prediction-v3.json'), 'utf8'),
) as ModelPrediction;

const find = (
  rows: ReturnType<typeof extractMarketRows>,
  market: string,
  line: string,
  side: string,
) =>
  rows.find((r) => r.market === market && r.line === line && r.side === side);

describe('parseLineKey', () => {
  it('convierte las claves de línea', () => {
    expect(parseLineKey('over_2_5')).toEqual(['over', '2.5']);
    expect(parseLineKey('under_10_5')).toEqual(['under', '10.5']);
    expect(parseLineKey('home')).toBeNull();
  });
});

describe('extractMarketRows (versión 3)', () => {
  const rows = extractMarketRows(v3);

  it('trae todos los mercados de Dixon-Coles y de extra_markets', () => {
    const count = (m: string) => rows.filter((r) => r.market === m).length;
    expect(count('goals_total')).toBe(10); // 5 líneas × over/under
    expect(count('btts')).toBe(2);
    expect(count('double_chance')).toBe(3);
    expect(count('clean_sheet_home')).toBe(2);
    expect(count('clean_sheet_away')).toBe(2);
    expect(count('correct_score')).toBe(4);
    expect(count('corners_home')).toBe(8);
    expect(count('corners_away')).toBe(8);
    expect(count('shots_on_target_home')).toBe(8);
    expect(count('shots_on_target_away')).toBe(8);
    expect(count('cards_total')).toBe(10);
    expect(count('first_half_result')).toBe(3);
    // No aprobados en Serie A: no vienen y no se inventan.
    expect(count('corners_total')).toBe(0);
    expect(count('first_half_goals')).toBe(0);
    expect(rows).toHaveLength(68);
    // El 1X2 sigue solo en pre_match_predictions.
    expect(count('match_result')).toBe(0);
  });

  it('probabilidad, valor esperado y model_version de cada mercado', () => {
    expect(find(rows, 'goals_total', '2.5', 'over')).toMatchObject({
      probability: 0.4858,
      expected: 0.8965 + 1.7203,
      modelVersion: v3.model_version,
    });
    expect(find(rows, 'btts', '', 'no')?.probability).toBeCloseTo(
      1 - 0.4856,
      12,
    );
    expect(find(rows, 'corners_home', '4.5', 'under')).toMatchObject({
      probability: 0.505,
      expected: 4.7853,
      modelVersion: 'mk1-crn-team-l135-nb-xi0.004-r50_t2023-2024',
    });
    expect(find(rows, 'cards_total', '3.5', 'over')?.modelVersion).toBe(
      'mk1-card-tot-ref-l135-po-xi0.002-r20-ref20_t2023-2024',
    );
    expect(find(rows, 'correct_score', '', '0-1')).toMatchObject({
      probability: 0.1261,
      expected: null,
    });
    expect(find(rows, 'first_half_result', '', 'draw')?.expected).toBeNull();
  });

  it('marca un solo lado más probable por grupo', () => {
    const groups = new Map<string, number>();
    for (const r of rows.filter((x) => x.isFavorite)) {
      const k = `${r.market}|${r.line}`;
      groups.set(k, (groups.get(k) ?? 0) + 1);
    }
    expect([...groups.values()].every((n) => n === 1)).toBe(true);
    expect(groups.size).toBe(
      new Set(rows.map((r) => `${r.market}|${r.line}`)).size,
    );
    expect(find(rows, 'goals_total', '2.5', 'under')?.isFavorite).toBe(true);
    expect(find(rows, 'correct_score', '', '0-1')?.isFavorite).toBe(true);
    expect(find(rows, 'double_chance', '', 'draw_or_away')?.isFavorite).toBe(
      true,
    );
  });
});

describe('extractMarketRows (versión 2, sin extra_markets)', () => {
  it('solo los de Dixon-Coles', () => {
    const v2 = { ...v3, extra_markets: undefined };
    const rows = extractMarketRows(v2);
    expect(rows).toHaveLength(23);
    expect(rows.some((r) => r.market.startsWith('corners'))).toBe(false);
  });

  it('versión 1: solo la línea 2.5 de goles y ambos anotan', () => {
    const v1 = {
      ...v3,
      extra_markets: undefined,
      dixon_coles: {
        home: 0.4,
        draw: 0.3,
        away: 0.3,
        expected_goals: { home: 1.2, away: 1 },
        over_2_5: 0.45,
        btts: 0.5,
        top_scores: [],
      },
    } as ModelPrediction;
    const rows = extractMarketRows(v1);
    expect(rows.map((r) => `${r.market}:${r.line}:${r.side}`)).toEqual([
      'goals_total:2.5:over',
      'goals_total:2.5:under',
      'btts::yes',
      'btts::no',
    ]);
  });
});
