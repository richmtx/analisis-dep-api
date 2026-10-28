import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { Prediction } from './entities/prediction.entity';
import {
  MAX_FIXTURES_PER_CALL,
  ModelServiceClient,
  ModelServiceUnavailableError,
} from './model-service.client';
import { ModelPrediction, ModelPredictionError } from './model-service.types';

/** Lo mínimo que se necesita de un partido para pedir su predicción. */
export interface FixtureRef {
  /** Id interno (fixtures.id). */
  id: number;
  apiFootballId: number;
}

export interface StoredPrediction {
  prediction: ModelPrediction;
  computedAt: Date;
}

export type PredictionsResult =
  | {
      available: true;
      modelVersion: string;
      /** Por id interno del partido. */
      predictions: Map<number, StoredPrediction>;
      /** Partidos que el servicio no pudo predecir, por id interno. */
      errors: Map<number, ModelPredictionError>;
    }
  | { available: false; reason: string };

@Injectable()
export class PredictionsService {
  private readonly logger = new Logger(PredictionsService.name);

  constructor(
    private readonly client: ModelServiceClient,
    @InjectRepository(Prediction)
    private readonly repo: Repository<Prediction>,
  ) {}

  /**
   * Predicciones de la versión actual del modelo. Usa las guardadas en la tabla
   * predictions y solo pide al servicio las que faltan. Nunca lanza por fallas del
   * servicio: devuelve available: false con el motivo.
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
    const modelVersion = await this.client.getModelVersion();
    const predictions = new Map<number, StoredPrediction>();
    const errors = new Map<number, ModelPredictionError>();
    if (!fixtures.length) {
      return { available: true, modelVersion, predictions, errors };
    }

    const saved = await this.repo.find({
      where: { fixtureId: In(fixtures.map((f) => f.id)), modelVersion },
    });
    for (const p of saved) {
      predictions.set(p.fixtureId, {
        prediction: p.response,
        computedAt: p.computedAt,
      });
    }

    const missing = fixtures.filter((f) => !predictions.has(f.id));
    const byApiId = new Map(missing.map((f) => [f.apiFootballId, f.id]));
    for (let i = 0; i < missing.length; i += MAX_FIXTURES_PER_CALL) {
      const chunk = missing.slice(i, i + MAX_FIXTURES_PER_CALL);
      const res = await this.client.predict(chunk.map((f) => f.apiFootballId));
      const computedAt = new Date();
      const rows: Partial<Prediction>[] = [];

      for (const p of res.predictions) {
        const fixtureId = byApiId.get(p.fixture_id);
        if (fixtureId === undefined) continue;
        predictions.set(fixtureId, { prediction: p, computedAt });
        rows.push({
          fixtureId,
          modelVersion: p.model_version,
          response: p,
          computedAt,
        });
      }
      for (const e of res.errors) {
        const fixtureId = byApiId.get(e.fixture_id);
        if (fixtureId !== undefined) errors.set(fixtureId, e);
      }
      // upsert: si otro pedido simultáneo ya la guardó, no falla por la llave única.
      if (rows.length) {
        await this.repo.upsert(rows, ['fixtureId', 'modelVersion']);
      }
      this.logger.log(
        `Servicio de modelos: ${res.predictions.length} predicciones nuevas, ${res.errors.length} errores (${modelVersion})`,
      );
    }

    return { available: true, modelVersion, predictions, errors };
  }
}
