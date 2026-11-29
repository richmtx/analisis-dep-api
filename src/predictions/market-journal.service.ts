import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, Repository } from 'typeorm';
import { FixtureTeamStats } from '../enrichment/entities/fixture-team-stats.entity';
import { Fixture } from '../football/entities/fixture.entity';
import { FINISHED_STATUSES, isNotStarted } from '../football/fixture-status';
import { PreMatchMarketPrediction } from './entities/pre-match-market-prediction.entity';
import {
  PendingReason,
  buildMatchFacts,
  countedCaptures,
  gradeSide,
  resolveGroup,
} from './markets/market-grading';
import { MarketRowInput, extractMarketRows } from './markets/market-rows';
import type { ModelPrediction } from './model-service.types';
import { isPreMatch } from './reuse-rules';

export interface CaptureInput {
  fixture: {
    id: number;
    statusShort: string;
    kickoffAt: Date;
  };
  prediction: ModelPrediction;
  computedAt: Date;
}

export interface CaptureResult {
  fixtures: number;
  /** Grupos (partido, mercado, línea) con captura nueva. */
  groupsCaptured: number;
  rowsInserted: number;
}

export interface GradeResult {
  fixtures: number;
  rowsGraded: number;
  groupsGraded: number;
  /** Grupos que cuentan y siguen sin calificar, por motivo. */
  groupsPending: Partial<Record<PendingReason, number>>;
}

const INSERT_CHUNK = 500;
const GRADE_BATCH = 200;
/** Diferencias menores no cuentan como cambio (ruido de punto flotante). */
const SAME_PROBABILITY = 1e-9;

type LatestRow = Pick<
  PreMatchMarketPrediction,
  'fixtureId' | 'market' | 'line' | 'side' | 'probability' | 'modelVersion'
> & { capturedAt: Date };

const groupKey = (fixtureId: number, market: string, line: string) =>
  `${fixtureId}|${market}|${line}`;

/**
 * ¿La captura nueva de un grupo es igual a la última guardada? Mismo
 * model_version y mismos lados con las mismas probabilidades.
 */
export function sameGroup(
  saved: readonly { side: string; probability: number; modelVersion: string }[],
  fresh: readonly { side: string; probability: number; modelVersion: string }[],
): boolean {
  if (saved.length !== fresh.length) return false;
  const bySide = new Map(saved.map((r) => [r.side, r]));
  return fresh.every((r) => {
    const s = bySide.get(r.side);
    return (
      s !== undefined &&
      s.modelVersion === r.modelVersion &&
      Math.abs(s.probability - r.probability) <= SAME_PROBABILITY
    );
  });
}

/**
 * Qué grupos de una predicción hay que guardar: los que no tienen captura, o
 * cuya última captura es anterior y distinta. Nunca reemplaza filas: solo
 * agrega capturas nuevas.
 */
export function groupsToCapture(
  fixtureId: number,
  computedAt: Date,
  rows: readonly MarketRowInput[],
  latest: ReadonlyMap<string, LatestRow[]>,
): MarketRowInput[] {
  const byGroup = new Map<string, MarketRowInput[]>();
  for (const r of rows) {
    const k = groupKey(fixtureId, r.market, r.line);
    byGroup.set(k, [...(byGroup.get(k) ?? []), r]);
  }
  const out: MarketRowInput[] = [];
  for (const [k, fresh] of byGroup) {
    const saved = latest.get(k);
    if (saved?.length) {
      if (saved[0].capturedAt.getTime() >= computedAt.getTime()) continue;
      if (sameGroup(saved, fresh)) continue;
    }
    out.push(...fresh);
  }
  return out;
}

/**
 * Bitácora de mercados (pre_match_market_predictions): guarda los mercados de
 * cada predicción hecha antes del inicio y los califica al terminar el partido.
 */
@Injectable()
export class MarketJournalService {
  private readonly logger = new Logger(MarketJournalService.name);

  constructor(
    @InjectRepository(PreMatchMarketPrediction)
    private readonly repo: Repository<PreMatchMarketPrediction>,
    @InjectRepository(Fixture)
    private readonly fixtures: Repository<Fixture>,
    @InjectRepository(FixtureTeamStats)
    private readonly teamStats: Repository<FixtureTeamStats>,
    private readonly dataSource: DataSource,
  ) {}

  /**
   * Guarda los mercados de las predicciones de partidos que no han empezado.
   * Solo predicciones calculadas antes del inicio; nunca para partidos ya
   * empezados o jugados (no hay capturas retroactivas).
   */
  async capture(
    inputs: readonly CaptureInput[],
    now = new Date(),
  ): Promise<CaptureResult> {
    const eligible = inputs.filter(
      (i) =>
        isNotStarted(i.fixture.statusShort) &&
        now.getTime() < i.fixture.kickoffAt.getTime() &&
        isPreMatch(i.fixture, i.computedAt),
    );
    const result: CaptureResult = {
      fixtures: 0,
      groupsCaptured: 0,
      rowsInserted: 0,
    };
    if (!eligible.length) return result;

    const latest = await this.latestGroups(eligible.map((i) => i.fixture.id));
    const values: Partial<PreMatchMarketPrediction>[] = [];
    for (const i of eligible) {
      const rows = groupsToCapture(
        i.fixture.id,
        i.computedAt,
        extractMarketRows(i.prediction),
        latest,
      );
      if (!rows.length) continue;
      result.fixtures++;
      result.groupsCaptured += new Set(
        rows.map((r) => `${r.market}|${r.line}`),
      ).size;
      for (const r of rows) {
        values.push({
          fixtureId: i.fixture.id,
          market: r.market,
          line: r.line,
          side: r.side,
          probability: r.probability,
          expected: r.expected,
          modelVersion: r.modelVersion.slice(0, 100),
          isFavorite: r.isFavorite,
          capturedAt: i.computedAt,
          kickoffAt: i.fixture.kickoffAt,
        });
      }
    }
    for (let k = 0; k < values.length; k += INSERT_CHUNK) {
      const res = await this.repo
        .createQueryBuilder()
        .insert()
        .values(values.slice(k, k + INSERT_CHUNK))
        // Si otro pedido simultáneo ya guardó la misma captura, no pasa nada.
        .orIgnore()
        .updateEntity(false)
        .execute();
      const affected = (res.raw as { affectedRows?: number })?.affectedRows;
      result.rowsInserted += affected ?? 0;
    }
    if (result.rowsInserted) {
      this.logger.log(
        `Bitácora de mercados: ${result.rowsInserted} filas nuevas (${result.groupsCaptured} grupos de ${result.fixtures} partidos)`,
      );
    }
    return result;
  }

  /** Cuántos de estos partidos ya tienen alguna captura de mercados. */
  async fixturesWithCaptures(fixtureIds: number[]): Promise<number> {
    if (!fixtureIds.length) return 0;
    const [row] = await this.dataSource.query<{ n: number | string }[]>(
      `SELECT COUNT(DISTINCT fixture_id) AS n FROM pre_match_market_predictions WHERE fixture_id IN (?)`,
      [fixtureIds],
    );
    return Number(row?.n ?? 0);
  }

  /** Última captura de cada grupo (partido, mercado, línea). */
  private async latestGroups(
    fixtureIds: number[],
  ): Promise<Map<string, LatestRow[]>> {
    const rows = await this.dataSource.query<
      {
        fixtureId: number;
        market: string;
        line: string;
        side: string;
        probability: number;
        modelVersion: string;
        capturedAt: Date;
      }[]
    >(
      `SELECT m.fixture_id AS fixtureId, m.market, m.line, m.side, m.probability,
              m.model_version AS modelVersion, m.captured_at AS capturedAt
       FROM pre_match_market_predictions m
       JOIN (SELECT fixture_id, market, line, MAX(captured_at) AS mx
             FROM pre_match_market_predictions
             WHERE fixture_id IN (?)
             GROUP BY fixture_id, market, line) l
         ON l.fixture_id = m.fixture_id AND l.market = m.market
        AND l.line = m.line AND l.mx = m.captured_at`,
      [fixtureIds],
    );
    const out = new Map<string, LatestRow[]>();
    for (const r of rows) {
      const k = groupKey(Number(r.fixtureId), r.market, r.line);
      out.set(k, [
        ...(out.get(k) ?? []),
        {
          ...r,
          fixtureId: Number(r.fixtureId),
          probability: Number(r.probability),
          capturedAt: new Date(r.capturedAt),
        },
      ]);
    }
    return out;
  }

  /**
   * Califica los partidos terminados: marca la captura que cuenta de cada grupo
   * (la última antes del inicio) y llena hit, log_loss y brier cuando hay
   * datos. Los que necesitan estadísticas esperan a la descarga definitiva.
   */
  async gradePending(): Promise<GradeResult> {
    const ids = (
      await this.dataSource.query<{ id: number }[]>(
        `SELECT DISTINCT m.fixture_id AS id
         FROM pre_match_market_predictions m
         JOIN fixtures f ON f.id = m.fixture_id
         WHERE f.status_short IN (?)
           AND (m.counted IS NULL OR (m.counted = 1 AND m.graded_at IS NULL))`,
        [[...FINISHED_STATUSES]],
      )
    ).map((r) => Number(r.id));
    const result: GradeResult = {
      fixtures: ids.length,
      rowsGraded: 0,
      groupsGraded: 0,
      groupsPending: {},
    };
    for (let k = 0; k < ids.length; k += GRADE_BATCH) {
      await this.gradeBatch(ids.slice(k, k + GRADE_BATCH), result);
    }
    if (result.rowsGraded) {
      this.logger.log(
        `Bitácora de mercados: ${result.groupsGraded} grupos calificados en ${result.fixtures} partidos`,
      );
    }
    return result;
  }

  private async gradeBatch(ids: number[], result: GradeResult): Promise<void> {
    const [fixtures, stats, rows] = await Promise.all([
      this.fixtures.find({
        select: {
          id: true,
          statusShort: true,
          kickoffAt: true,
          homeTeamId: true,
          awayTeamId: true,
          fulltimeHome: true,
          fulltimeAway: true,
          halftimeHome: true,
          halftimeAway: true,
          detailsFetchedAt: true,
        },
        where: { id: In(ids) },
      }),
      this.teamStats.find({ where: { fixtureId: In(ids) } }),
      this.repo.find({ where: { fixtureId: In(ids) } }),
    ]);
    const now = new Date();
    await this.dataSource.transaction(async (em) => {
      for (const f of fixtures) {
        const mine = rows.filter((r) => r.fixtureId === f.id);
        const counted = new Set(countedCaptures(mine, f.kickoffAt));
        const toCount = mine.filter(
          (r) => counted.has(r) && r.counted !== true,
        );
        const toDrop = mine.filter(
          (r) => !counted.has(r) && r.counted !== false,
        );
        if (toCount.length)
          await em.update(
            PreMatchMarketPrediction,
            { id: In(toCount.map((r) => r.id)) },
            { counted: true },
          );
        if (toDrop.length)
          await em.update(
            PreMatchMarketPrediction,
            { id: In(toDrop.map((r) => r.id)) },
            { counted: false },
          );

        const facts = buildMatchFacts({
          ...f,
          homeStats: stats.find(
            (s) => s.fixtureId === f.id && s.teamId === f.homeTeamId,
          ),
          awayStats: stats.find(
            (s) => s.fixtureId === f.id && s.teamId === f.awayTeamId,
          ),
        });
        const groups = new Map<string, PreMatchMarketPrediction[]>();
        for (const r of counted) {
          if (r.gradedAt) continue;
          const k = `${r.market}|${r.line}`;
          groups.set(k, [...(groups.get(k) ?? []), r]);
        }
        for (const g of groups.values()) {
          const res = resolveGroup(g[0].market, g[0].line, facts);
          if (res.kind === 'pending') {
            result.groupsPending[res.reason] =
              (result.groupsPending[res.reason] ?? 0) + 1;
            continue;
          }
          for (const r of g) {
            const grade = gradeSide(r.probability, res.occurred(r.side));
            await em.update(PreMatchMarketPrediction, r.id, {
              actual: res.actual,
              hit: grade.hit,
              logLoss: grade.logLoss,
              brier: grade.brier,
              gradedAt: now,
            });
            result.rowsGraded++;
          }
          result.groupsGraded++;
        }
      }
    });
  }
}
