import { HttpService } from '@nestjs/axios';
import { HttpException, HttpStatus, Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { AxiosResponse, isAxiosError } from 'axios';
import { firstValueFrom } from 'rxjs';
import { MoreThan, Repository } from 'typeorm';
import { ApiFootballStatus, ApiStatusEnvelope } from './api-football.types';
import { ApiRawResponse } from './entities/api-raw-response.entity';
import {
  ApiFixturesResponse,
  ApiFootballEnvelope,
  ApiLeaguesResponse,
} from './models';

type Params = Record<string, string | number>;

export interface ApiCallOptions {
  /** Si hay una respuesta guardada sin errores más reciente que esto, se usa en vez de llamar. 0 = sin caché. */
  maxAgeHours?: number;
  /** Ignora la caché y siempre llama a la API. */
  force?: boolean;
}

export interface ApiCallResult<T> {
  data: T;
  /** true si vino de api_raw_responses y no se gastó una solicitud. */
  fromCache: boolean;
  rawResponseId: number;
}

/** API-Football respondió con error (HTTP de error o algo dentro de "errors"). */
export class ApiFootballError extends HttpException {
  constructor(message: string, apiErrors?: unknown) {
    super(
      {
        statusCode: HttpStatus.BAD_GATEWAY,
        error: 'API-Football',
        message,
        apiErrors,
      },
      HttpStatus.BAD_GATEWAY,
    );
  }
}

@Injectable()
export class ApiFootballService {
  private readonly logger = new Logger(ApiFootballService.name);

  constructor(
    private readonly http: HttpService,
    @InjectRepository(ApiRawResponse)
    private readonly rawResponses: Repository<ApiRawResponse>,
  ) {}

  /** Estado de la cuenta y consumo del día. Esta llamada no cuenta contra el límite. */
  async getStatus(): Promise<ApiFootballStatus> {
    const { data } = await firstValueFrom(
      this.http.get<ApiStatusEnvelope<ApiFootballStatus | []>>('/status'),
    );

    // API-Football responde 200 aunque haya errores (p. ej. key inválida).
    const errors = Object.values(data.errors ?? {});
    if (errors.length) {
      throw new Error(`API-Football: ${errors.join('; ')}`);
    }
    if (Array.isArray(data.response)) {
      throw new Error('API-Football: respuesta vacía de /status');
    }
    return data.response;
  }

  /** GET /leagues?id=... */
  getLeague(
    leagueId: number,
    options?: ApiCallOptions,
  ): Promise<ApiCallResult<ApiLeaguesResponse>> {
    return this.request<ApiLeaguesResponse>(
      '/leagues',
      { id: leagueId },
      options,
    );
  }

  /** GET /fixtures?league=...&season=... (todos los partidos de la temporada, sin paginar). */
  getFixtures(
    leagueId: number,
    season: number,
    options?: ApiCallOptions,
  ): Promise<ApiCallResult<ApiFixturesResponse>> {
    return this.request<ApiFixturesResponse>(
      '/fixtures',
      { league: leagueId, season },
      options,
    );
  }

  /**
   * Llama a la API (o usa la caché), guarda la respuesta cruda y valida "errors".
   * La respuesta cruda se guarda aunque traiga errores, para poder revisarla después.
   */
  private async request<T extends ApiFootballEnvelope<unknown, unknown>>(
    endpoint: string,
    params: Params,
    { maxAgeHours = 0, force = false }: ApiCallOptions = {},
  ): Promise<ApiCallResult<T>> {
    const paramsKey = buildParamsKey(params);

    if (maxAgeHours > 0 && !force) {
      const cached = await this.rawResponses.findOne({
        where: {
          endpoint,
          paramsKey,
          hasErrors: false,
          fetchedAt: MoreThan(new Date(Date.now() - maxAgeHours * 3_600_000)),
        },
        order: { fetchedAt: 'DESC' },
      });
      if (cached) {
        this.logger.log(
          `${endpoint}?${paramsKey} desde caché (descargada ${cached.fetchedAt.toISOString()})`,
        );
        return {
          data: cached.response as T,
          fromCache: true,
          rawResponseId: cached.id,
        };
      }
    }

    let res: AxiosResponse<T>;
    try {
      res = await firstValueFrom(this.http.get<T>(endpoint, { params }));
    } catch (err) {
      if (isAxiosError<T>(err) && err.response) {
        this.logRateLimit(endpoint, paramsKey, err.response);
        await this.saveRaw(endpoint, params, paramsKey, err.response, true);
        throw new ApiFootballError(
          `HTTP ${err.response.status} en ${endpoint}?${paramsKey}`,
          err.response.data,
        );
      }
      throw new ApiFootballError(
        `Sin respuesta de ${endpoint}?${paramsKey}: ${err instanceof Error ? err.message : String(err)}`,
      );
    }

    this.logRateLimit(endpoint, paramsKey, res);
    const errors = collectErrors(res.data?.errors);
    const raw = await this.saveRaw(
      endpoint,
      params,
      paramsKey,
      res,
      errors.length > 0,
    );

    if (errors.length) {
      throw new ApiFootballError(
        `${endpoint}?${paramsKey}: ${errors.join('; ')}`,
        res.data.errors,
      );
    }
    if (res.data.paging && res.data.paging.total > 1) {
      this.logger.warn(
        `${endpoint}?${paramsKey} tiene ${res.data.paging.total} páginas; solo se leyó la primera`,
      );
    }
    return { data: res.data, fromCache: false, rawResponseId: raw.id };
  }

  private saveRaw(
    endpoint: string,
    params: Params,
    paramsKey: string,
    res: AxiosResponse<unknown>,
    hasErrors: boolean,
  ): Promise<ApiRawResponse> {
    return this.rawResponses.save(
      this.rawResponses.create({
        endpoint,
        params,
        paramsKey,
        httpStatus: res.status,
        hasErrors,
        response: res.data ?? null,
      }),
    );
  }

  private logRateLimit(
    endpoint: string,
    paramsKey: string,
    res: AxiosResponse<unknown>,
  ): void {
    const remaining = res.headers['x-ratelimit-requests-remaining'] as
      string | undefined;
    const limit = res.headers['x-ratelimit-requests-limit'] as
      string | undefined;
    this.logger.log(
      `${endpoint}?${paramsKey} → HTTP ${res.status}. x-ratelimit-requests-remaining: ${remaining ?? 'n/d'}${limit ? ` de ${limit}` : ''}`,
    );
  }
}

/** "season=2024&league=262" y "league=262&season=2024" deben dar la misma clave. */
function buildParamsKey(params: Params): string {
  return Object.keys(params)
    .sort()
    .map((k) => `${k}=${params[k]}`)
    .join('&');
}

/** "errors" es [] cuando todo salió bien, o un objeto { motivo: mensaje } con error. */
function collectErrors(errors: unknown): string[] {
  if (!errors) return [];
  if (Array.isArray(errors)) return errors.map(String);
  if (typeof errors === 'object') {
    return Object.entries(errors).map(([k, v]) => `${k}: ${String(v)}`);
  }
  return [JSON.stringify(errors)];
}
