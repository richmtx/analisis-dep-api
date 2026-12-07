import { HttpService } from '@nestjs/axios';
import { Injectable } from '@nestjs/common';
import { AxiosResponse, isAxiosError } from 'axios';
import { Observable, firstValueFrom } from 'rxjs';
import {
  ModelHealthResponse,
  ModelPredictionsResponse,
} from './model-service.types';

const LIGA_MX_API_ID = 262;

/** Máximo de partidos por llamada que acepta POST /predictions. */
export const MAX_FIXTURES_PER_CALL = 50;

/** El servicio de modelos no respondió, respondió con error o no tiene parámetros cargados. */
export class ModelServiceUnavailableError extends Error {}

/** Cliente HTTP de analisis-dep-model (MODEL_SERVICE_URL). */
@Injectable()
export class ModelServiceClient {
  constructor(private readonly http: HttpService) {}

  /**
   * Versión de los parámetros con los que predice el servicio ahora, por id de
   * liga en API-Football. Las ligas que no aparecen no tienen modelo.
   */
  async getModelVersions(): Promise<Map<number, string>> {
    const data = await this.call(() =>
      this.http.get<ModelHealthResponse>('/health', { timeout: 5000 }),
    );
    const versions = new Map<number, string>();
    if (data.supported_leagues) {
      for (const l of data.supported_leagues) {
        versions.set(l.api_football_id, l.model_version);
      }
    } else if (data.model_version) {
      // Servicio anterior a las ligas europeas: solo Liga MX.
      versions.set(LIGA_MX_API_ID, data.model_version);
    }
    if (!versions.size) {
      throw new ModelServiceUnavailableError(
        'El servicio de modelos no tiene parámetros cargados para ninguna liga (faltan reports/params.json y reports/params-europe.json).',
      );
    }
    return versions;
  }

  /** POST /predictions con ids de API-Football (máximo 50). */
  predict(apiFixtureIds: number[]): Promise<ModelPredictionsResponse> {
    return this.call(() =>
      this.http.post<ModelPredictionsResponse>('/predictions', {
        fixture_ids: apiFixtureIds,
      }),
    );
  }

  /**
   * GET /performance: evaluación histórica del modelo (reports/desempeno.json
   * del servicio). Responde 503 si el servicio no tiene el archivo.
   */
  getPerformance(): Promise<Record<string, unknown>> {
    return this.call(() =>
      this.http.get<Record<string, unknown>>('/performance', {
        timeout: 15000,
      }),
    );
  }

  /** GET /ratings?league=&date=: fuerza de cada equipo de la temporada actual. */
  getRatings(league: number, date: string): Promise<Record<string, unknown>> {
    return this.call(() =>
      this.http.get<Record<string, unknown>>('/ratings', {
        params: { league, date },
        timeout: 30000,
      }),
    );
  }

  /** GET /ratings/history?league=&team=a,b: evolución semanal de uno o dos equipos. */
  getRatingsHistory(
    league: number,
    teamApiIds: number[],
  ): Promise<Record<string, unknown>> {
    return this.call(() =>
      this.http.get<Record<string, unknown>>('/ratings/history', {
        params: { league, team: teamApiIds.join(',') },
        timeout: 30000,
      }),
    );
  }

  private async call<T>(send: () => Observable<AxiosResponse<T>>): Promise<T> {
    try {
      const res = await firstValueFrom(send());
      return res.data;
    } catch (err) {
      throw new ModelServiceUnavailableError(describe(err));
    }
  }
}

function describe(err: unknown): string {
  if (isAxiosError<{ detail?: unknown }>(err)) {
    const target = `${err.config?.method?.toUpperCase() ?? ''} ${err.config?.url ?? ''}`;
    if (err.response) {
      const detail = err.response.data?.detail;
      return `${target} respondió HTTP ${err.response.status}${detail ? `: ${typeof detail === 'string' ? detail : JSON.stringify(detail)}` : ''}`;
    }
    return `${target} sin respuesta (${err.code ?? err.message})`;
  }
  return err instanceof Error ? err.message : String(err);
}
