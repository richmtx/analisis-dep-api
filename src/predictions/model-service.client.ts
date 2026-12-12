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

/** Cuerpo de error del servicio: `detail` de FastAPI (texto o { code, message }). */
export interface ModelErrorDetail {
  code: string | null;
  message: string | null;
}

/**
 * El servicio de modelos no respondió, respondió con error o no tiene
 * parámetros cargados. `status` es el código HTTP que respondió (null si no
 * respondió) y `detail` su motivo, para quien quiera reenviarlo tal cual.
 */
export class ModelServiceUnavailableError extends Error {
  constructor(
    message: string,
    readonly status: number | null = null,
    readonly detail: ModelErrorDetail | null = null,
  ) {
    super(message);
  }
}

/** Resultado fijado de POST /simulation (ids de API-Football). */
export interface ModelFixedResult {
  fixture_id: number;
  result?: 'home' | 'draw' | 'away';
  home_goals?: number;
  away_goals?: number;
}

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

  /** GET /simulation?league=: simulación base del resto de la temporada. */
  getSimulation(league: number): Promise<Record<string, unknown>> {
    return this.call(() =>
      this.http.get<Record<string, unknown>>('/simulation', {
        params: { league },
        timeout: 120000,
      }),
    );
  }

  /** POST /simulation: escenario con resultados fijados. */
  simulateScenario(
    league: number,
    fixedResults: ModelFixedResult[],
  ): Promise<Record<string, unknown>> {
    return this.call(() =>
      this.http.post<Record<string, unknown>>(
        '/simulation',
        { league, fixed_results: fixedResults },
        { timeout: 120000 },
      ),
    );
  }

  /** POST /hypothetical: partido entre dos equipos de la liga (ids de API-Football). */
  hypothetical(body: {
    league: number;
    home_team_id: number;
    away_team_id: number;
    venue: 'home' | 'neutral';
  }): Promise<Record<string, unknown>> {
    return this.call(() =>
      this.http.post<Record<string, unknown>>('/hypothetical', body, {
        timeout: 60000,
      }),
    );
  }

  private async call<T>(send: () => Observable<AxiosResponse<T>>): Promise<T> {
    try {
      const res = await firstValueFrom(send());
      return res.data;
    } catch (err) {
      throw new ModelServiceUnavailableError(
        describe(err),
        isAxiosError(err) ? (err.response?.status ?? null) : null,
        isAxiosError(err) ? errorDetail(err.response?.data) : null,
      );
    }
  }
}

function errorDetail(data: unknown): ModelErrorDetail | null {
  const detail = (data as { detail?: unknown } | null | undefined)?.detail;
  if (typeof detail === 'string') return { code: null, message: detail };
  if (detail && typeof detail === 'object') {
    const d = detail as { code?: unknown; message?: unknown };
    return {
      code: typeof d.code === 'string' ? d.code : null,
      message: typeof d.message === 'string' ? d.message : null,
    };
  }
  return null;
}

function describe(err: unknown): string {
  if (isAxiosError<{ detail?: unknown }>(err)) {
    const target = `${err.config?.method?.toUpperCase() ?? ''} ${err.config?.url ?? ''}`;
    if (err.response) {
      const detail = err.response.data?.detail;
      const text =
        typeof detail === 'string'
          ? detail
          : (errorDetail(err.response.data)?.message ??
            (detail ? JSON.stringify(detail) : null));
      return `${target} respondió HTTP ${err.response.status}${text ? `: ${text}` : ''}`;
    }
    return `${target} sin respuesta (${err.code ?? err.message})`;
  }
  return err instanceof Error ? err.message : String(err);
}
