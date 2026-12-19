import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { Competition } from '../football/entities/competition.entity';
import { Fixture } from '../football/entities/fixture.entity';
import { FINISHED_STATUSES } from '../football/fixture-status';
import { OddsService } from '../odds/odds.service';
import { MarketJournalService } from './market-journal.service';
import { PreMatchPrediction } from './entities/pre-match-prediction.entity';
import { Prediction } from './entities/prediction.entity';
import {
  MAX_FIXTURES_PER_CALL,
  ModelServiceClient,
  ModelServiceUnavailableError,
} from './model-service.client';
import { ModelPrediction, ModelPredictionError } from './model-service.types';
import {
  PreMatchCaptureState,
  shouldCapturePreMatch,
} from './pre-match-captures';
import {
  canReuseSaved,
  isPreMatch,
  needsSchemaRefresh,
  requiredSchemaVersion,
} from './reuse-rules';

/** Lo mínimo que se necesita de un partido para pedir su predicción. */
export interface FixtureRef {
  /** Id interno (fixtures.id). */
  id: number;
  apiFootballId: number;
  /** Id interno (competitions.id). */
  competitionId: number;
  statusShort: string;
  kickoffAt: Date;
}

export interface StoredPrediction {
  prediction: ModelPrediction;
  computedAt: Date;
}

export type PredictionsResult =
  | {
      available: true;
      /** Versión vigente de cada liga con modelo, por id de API-Football. */
      modelVersions: Map<number, string>;
      /** Por id interno del partido. */
      predictions: Map<number, StoredPrediction>;
      /** Partidos que no tienen predicción (incluye ligas sin modelo), por id interno. */
      errors: Map<number, ModelPredictionError>;
    }
  | { available: false; reason: string };

@Injectable()
export class PredictionsService {
  private readonly logger = new Logger(PredictionsService.name);
  /** response_schema_version de la última respuesta del servicio (null = aún no responde). */
  private serviceSchemaVersion: number | null = null;

  constructor(
    private readonly client: ModelServiceClient,
    @InjectRepository(Prediction)
    private readonly repo: Repository<Prediction>,
    @InjectRepository(PreMatchPrediction)
    private readonly preMatch: Repository<PreMatchPrediction>,
    @InjectRepository(Competition)
    private readonly competitions: Repository<Competition>,
    @InjectRepository(Fixture)
    private readonly fixtures: Repository<Fixture>,
    private readonly odds: OddsService,
    private readonly marketJournal: MarketJournalService,
  ) {}

  /**
   * Predicciones con la versión actual del modelo de la liga de cada partido. Usa
   * las guardadas en la tabla predictions cuando siguen vigentes (reuse-rules.ts)
   * y solo pide al servicio las demás. Los partidos de ligas sin modelo no se
   * piden: vuelven en errors como unsupported_competition. Nunca lanza por fallas
   * del servicio: devuelve available: false con el motivo.
   */
  async getForFixtures(fixtures: FixtureRef[]): Promise<PredictionsResult> {
    try {
      return await this.load(fixtures);
    } catch (err) {
      if (err instanceof ModelServiceUnavailableError) {
        this.logger.warn(`Servicio de modelos no disponible: ${err.message}`);
        return { available: false, reason: err.message };
      }
      throw err;
    }
  }

  private async load(fixtures: FixtureRef[]): Promise<PredictionsResult> {
    const modelVersions = await this.client.getModelVersions();
    const predictions = new Map<number, StoredPrediction>();
    const errors = new Map<number, ModelPredictionError>();
    const result = {
      available: true as const,
      modelVersions,
      predictions,
      errors,
    };
    if (!fixtures.length) return result;

    // Versión que corresponde a cada partido según su liga.
    const leagueOf = await this.leagueApiIds(fixtures);
    const versionOf = new Map<number, string>();
    const supported: FixtureRef[] = [];
    for (const f of fixtures) {
      const leagueId = leagueOf.get(f.competitionId);
      const version =
        leagueId === undefined ? undefined : modelVersions.get(leagueId);
      if (version === undefined) {
        errors.set(f.id, {
          fixture_id: f.apiFootballId,
          code: 'unsupported_competition',
          message: `El servicio de modelos no tiene modelo para la liga ${leagueId ?? '?'}; solo para ${[...modelVersions.keys()].join(', ')}.`,
        });
        continue;
      }
      versionOf.set(f.id, version);
      supported.push(f);
    }
    if (!supported.length) return result;

    const [saved, latestResults] = await Promise.all([
      this.repo.find({
        where: { fixtureId: In(supported.map((f) => f.id)) },
      }),
      this.latestResultAt([...new Set(supported.map((f) => f.competitionId))]),
    ]);
    const savedOf = new Map<number, Prediction>();
    for (const p of saved) {
      if (p.modelVersion === versionOf.get(p.fixtureId)) {
        savedOf.set(p.fixtureId, p);
      }
    }

    const toRequest: FixtureRef[] = [];
    for (const f of supported) {
      const s = savedOf.get(f.id);
      const latest = latestResults.get(f.competitionId) ?? null;
      if (
        s &&
        !needsSchemaRefresh(
          s.responseSchemaVersion,
          requiredSchemaVersion(this.serviceSchemaVersion),
        ) &&
        canReuseSaved(f, s.computedAt, latest)
      ) {
        predictions.set(f.id, {
          prediction: s.response,
          computedAt: s.computedAt,
        });
      } else {
        toRequest.push(f);
      }
    }

    const byApiId = new Map(toRequest.map((f) => [f.apiFootballId, f]));
    for (let i = 0; i < toRequest.length; i += MAX_FIXTURES_PER_CALL) {
      const chunk = toRequest.slice(i, i + MAX_FIXTURES_PER_CALL);
      // Se toma antes de pedir: un resultado que llegue mientras el servicio
      // calcula queda después de computedAt y provoca otra predicción.
      const computedAt = new Date();
      const res = await this.client.predict(chunk.map((f) => f.apiFootballId));
      const schemaVersion = res.response_schema_version ?? 1;
      this.serviceSchemaVersion = schemaVersion;
      const rows: Partial<Prediction>[] = [];

      for (const p of res.predictions) {
        const fixture = byApiId.get(p.fixture_id);
        if (!fixture) continue;
        predictions.set(fixture.id, { prediction: p, computedAt });
        const row = {
          fixtureId: fixture.id,
          modelVersion: p.model_version,
          response: p,
          computedAt,
        };
        // La versión solo va a predictions.
        rows.push({ ...row, responseSchemaVersion: schemaVersion });
      }
      for (const e of res.errors) {
        const fixture = byApiId.get(e.fixture_id);
        if (fixture) errors.set(fixture.id, e);
      }
      // upsert: reemplaza la predicción vencida y no falla si otro pedido
      // simultáneo ya la guardó.
      if (rows.length) {
        await this.repo.upsert(rows, ['fixtureId', 'modelVersion']);
      }
      this.logger.log(
        `Servicio de modelos: ${res.predictions.length} predicciones nuevas, ${res.errors.length} errores`,
      );
    }

    await this.capturePreMatch(
      supported.flatMap((f) => {
        const p = predictions.get(f.id);
        return p
          ? [{ fixture: f, prediction: p.prediction, computedAt: p.computedAt }]
          : [];
      }),
    );
    await this.captureMarkets(supported, predictions);
    return result;
  }

  /**
   * Bitácora 1X2 (pre_match_predictions): guarda una captura nueva de cada
   * partido que no ha empezado si la predicción (nueva o reutilizada) se
   * calculó antes del inicio y cambió respecto a la última captura
   * (pre-match-captures.ts). Nunca modifica ni borra capturas. Cada captura
   * lleva la última captura de cuotas que existía al calcularla. Devuelve
   * cuántas filas se insertaron.
   */
  async capturePreMatch(
    inputs: readonly {
      fixture: Pick<FixtureRef, 'id' | 'statusShort' | 'kickoffAt'>;
      prediction: ModelPrediction;
      computedAt: Date;
    }[],
    now = new Date(),
  ): Promise<number> {
    const eligible = inputs.filter(
      (i) =>
        now.getTime() < i.fixture.kickoffAt.getTime() &&
        isPreMatch(i.fixture, i.computedAt),
    );
    if (!eligible.length) return 0;

    const latest = await this.latestPreMatch(eligible.map((i) => i.fixture.id));
    const rows: Partial<PreMatchPrediction>[] = [];
    for (const i of eligible) {
      const dc = i.prediction.dixon_coles;
      const fresh = {
        computedAt: i.computedAt,
        modelVersion: i.prediction.model_version,
        home: dc.home,
        draw: dc.draw,
        away: dc.away,
      };
      if (!shouldCapturePreMatch(latest.get(i.fixture.id), fresh)) continue;
      rows.push({
        fixtureId: i.fixture.id,
        modelVersion: i.prediction.model_version,
        response: i.prediction,
        computedAt: i.computedAt,
        kickoffAt: i.fixture.kickoffAt,
      });
    }
    if (!rows.length) return 0;

    // Cuotas: la última captura antes del momento de cada predicción.
    const byTime = new Map<number, Partial<PreMatchPrediction>[]>();
    for (const r of rows) {
      const t = r.computedAt!.getTime();
      byTime.set(t, [...(byTime.get(t) ?? []), r]);
    }
    for (const [t, group] of byTime) {
      const markets = await this.odds.latestBefore(
        group.map((r) => ({ id: r.fixtureId!, kickoffAt: r.kickoffAt! })),
        new Date(t),
      );
      for (const r of group) {
        r.oddsSnapshotId = markets.get(r.fixtureId!)?.id ?? null;
      }
    }

    const res = await this.preMatch
      .createQueryBuilder()
      .insert()
      .values(rows)
      // Si otro pedido simultáneo ya guardó la misma captura (mismo partido y
      // computed_at), no pasa nada.
      .orIgnore()
      // Con IGNORE puede no insertarse ninguna fila; TypeORM fallaría al
      // intentar asignar los ids generados a las entidades.
      .updateEntity(false)
      .execute();
    const inserted =
      (res.raw as { affectedRows?: number } | undefined)?.affectedRows ?? 0;
    if (inserted) {
      this.logger.log(`Bitácora 1X2: ${inserted} capturas nuevas`);
    }
    return inserted;
  }

  /** Última captura 1X2 de cada partido (por id interno). */
  private async latestPreMatch(
    fixtureIds: number[],
  ): Promise<Map<number, PreMatchCaptureState>> {
    const rows = await this.preMatch.manager.query<
      {
        fixtureId: number | string;
        computedAt: Date | string;
        modelVersion: string;
        home: number | string | null;
        draw: number | string | null;
        away: number | string | null;
      }[]
    >(
      `SELECT p.fixture_id AS fixtureId, p.computed_at AS computedAt,
              p.model_version AS modelVersion,
              JSON_EXTRACT(p.response, '$.dixon_coles.home') AS home,
              JSON_EXTRACT(p.response, '$.dixon_coles.draw') AS draw,
              JSON_EXTRACT(p.response, '$.dixon_coles.away') AS away
       FROM pre_match_predictions p
       JOIN (SELECT fixture_id, MAX(computed_at) AS mx
             FROM pre_match_predictions
             WHERE fixture_id IN (?)
             GROUP BY fixture_id) l
         ON l.fixture_id = p.fixture_id AND l.mx = p.computed_at`,
      [fixtureIds],
    );
    const out = new Map<number, PreMatchCaptureState>();
    for (const r of rows) {
      out.set(Number(r.fixtureId), {
        computedAt: utcDate(r.computedAt),
        modelVersion: r.modelVersion,
        home: Number(r.home),
        draw: Number(r.draw),
        away: Number(r.away),
      });
    }
    return out;
  }

  /**
   * Bitácora de mercados: guarda los mercados de las predicciones (nuevas o
   * reutilizadas) de partidos que no han empezado, si cambiaron desde la última
   * captura. No toca pre_match_predictions. Un error aquí no afecta a las
   * predicciones.
   */
  private async captureMarkets(
    fixtures: FixtureRef[],
    predictions: Map<number, StoredPrediction>,
  ): Promise<void> {
    const inputs = fixtures.flatMap((f) => {
      const p = predictions.get(f.id);
      return p
        ? [{ fixture: f, prediction: p.prediction, computedAt: p.computedAt }]
        : [];
    });
    try {
      await this.marketJournal.capture(inputs);
    } catch (err) {
      this.logger.error(
        `No se pudieron guardar los mercados en la bitácora: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  /** competitions.id → id de la liga en API-Football. */
  private async leagueApiIds(
    fixtures: FixtureRef[],
  ): Promise<Map<number, number>> {
    const ids = [...new Set(fixtures.map((f) => f.competitionId))];
    const rows = await this.competitions.find({
      select: { id: true, apiFootballId: true },
      where: { id: In(ids) },
    });
    return new Map(rows.map((c) => [c.id, c.apiFootballId]));
  }

  /** Por competitions.id: cuándo se guardó el último resultado (partido terminado). */
  private async latestResultAt(
    competitionIds: number[],
  ): Promise<Map<number, Date>> {
    const rows = await this.fixtures
      .createQueryBuilder('f')
      .select('f.competitionId', 'competitionId')
      .addSelect('MAX(f.updatedAt)', 'latest')
      .where('f.competitionId IN (:...ids)', { ids: competitionIds })
      .andWhere('f.statusShort IN (:...statuses)', {
        statuses: [...FINISHED_STATUSES],
      })
      .groupBy('f.competitionId')
      .getRawMany<{ competitionId: number; latest: Date | string | null }>();
    const out = new Map<number, Date>();
    for (const r of rows) {
      if (r.latest) out.set(Number(r.competitionId), utcDate(r.latest));
    }
    return out;
  }
}

/** mysql2 devuelve Date; si llega como texto 'YYYY-MM-DD HH:MM:SS', está en UTC. */
function utcDate(v: Date | string): Date {
  return v instanceof Date ? v : new Date(`${v.replace(' ', 'T')}Z`);
}
