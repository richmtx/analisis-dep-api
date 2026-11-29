import { HttpService } from '@nestjs/axios';
import { HttpException, HttpStatus, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { AxiosResponse, isAxiosError } from 'axios';
import { firstValueFrom } from 'rxjs';
import { MoreThan, Repository } from 'typeorm';
import { ApiFootballConfig } from '../config/configuration';
import { ApiFootballStatus, ApiStatusEnvelope } from './api-football.types';
import { ApiRawResponse } from './entities/api-raw-response.entity';
import {
  ApiFixturesResponse,
  ApiFootballEnvelope,
  ApiLeaguesResponse,
} from './models';

type Params = Record<string, string | number>;

const MINUTE_MS = 60_000;
/** Máximo de ids en /fixtures?ids= (la API responde error con 21). */
export const MAX_IDS_PER_REQUEST = 20;

const leagueQuery = (leagueId: number) =>
  ({ endpoint: '/leagues', params: { id: leagueId } }) as const;
const fixturesQuery = (leagueId: number, season: number) =>
  ({ endpoint: '/fixtures', params: { league: leagueId, season } }) as const;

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
  /** Momentos de las últimas solicitudes reales, para no pasar el límite por minuto. */
  private readonly recentCalls: number[] = [];
  private throttleQueue: Promise<void> = Promise.resolve();
  private realRequests = 0;
  /** Último x-ratelimit-requests-remaining recibido; el límite diario se reinicia a las 00:00 UTC. */
  private lastHeaderRemaining: { value: number; utcDay: string } | null = null;
  /** Límite propio por minuto (API_FOOTBALL_RATE_LIMIT_PER_MINUTE), por debajo del del plan. */
  private readonly requestsPerMinute: number;

  constructor(
    private readonly http: HttpService,
    @InjectRepository(ApiRawResponse)
    private readonly rawResponses: Repository<ApiRawResponse>,
    config: ConfigService,
  ) {
    this.requestsPerMinute =
      config.getOrThrow<ApiFootballConfig>('apiFootball').rateLimitPerMinute;
    this.logger.log(
      `Límite configurado: ${this.requestsPerMinute} solicitudes por minuto`,
    );
  }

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

  /**
   * Solicitudes que quedan hoy. /status tarda en reflejar lo gastado, así que se
   * toma el menor entre /status y el último encabezado de una respuesta de hoy.
   */
  async getRemainingToday(): Promise<number> {
    const { requests } = await this.getStatus();
    const fromStatus = requests.limit_day - requests.current;
    const today = new Date().toISOString().slice(0, 10);
    const header = this.lastHeaderRemaining;
    return header?.utcDay === today
      ? Math.min(fromStatus, header.value)
      : fromStatus;
  }

  /** GET /leagues?id=... */
  getLeague(
    leagueId: number,
    options?: ApiCallOptions,
  ): Promise<ApiCallResult<ApiLeaguesResponse>> {
    const { endpoint, params } = leagueQuery(leagueId);
    return this.request<ApiLeaguesResponse>(endpoint, params, options);
  }

  /** GET /fixtures?league=...&season=... (todos los partidos de la temporada, sin paginar). */
  getFixtures(
    leagueId: number,
    season: number,
    options?: ApiCallOptions,
  ): Promise<ApiCallResult<ApiFixturesResponse>> {
    const { endpoint, params } = fixturesQuery(leagueId, season);
    return this.request<ApiFixturesResponse>(endpoint, params, options);
  }

  /**
   * GET /fixtures?ids=a-b-c (máximo 20). Cada partido trae además events,
   * lineups, statistics y players. Sin caché: siempre gasta una solicitud.
   */
  getFixturesByIds(
    apiFixtureIds: number[],
  ): Promise<ApiCallResult<ApiFixturesResponse>> {
    if (!apiFixtureIds.length || apiFixtureIds.length > MAX_IDS_PER_REQUEST) {
      throw new Error(
        `getFixturesByIds acepta de 1 a ${MAX_IDS_PER_REQUEST} ids (llegaron ${apiFixtureIds.length})`,
      );
    }
    return this.request<ApiFixturesResponse>('/fixtures', {
      ids: apiFixtureIds.join('-'),
    });
  }

  /**
   * GET /fixtures?live=262-39-…: partidos en juego de esas ligas (ids separados
   * por guion). Un partido que ya terminó deja de aparecer. Sin caché.
   */
  getLiveFixtures(
    leagueIds: readonly number[],
  ): Promise<ApiCallResult<ApiFixturesResponse>> {
    return this.request<ApiFixturesResponse>('/fixtures', {
      live: leagueIds.join('-'),
    });
  }

  /**
   * GET /standings?league=&season=: tabla de posiciones (1 solicitud). Sin caché.
   * La forma se convierte en standings-parser.ts.
   */
  getStandings(
    leagueId: number,
    season: number,
  ): Promise<ApiCallResult<ApiFootballEnvelope<unknown, unknown>>> {
    return this.request<ApiFootballEnvelope<unknown, unknown>>('/standings', {
      league: leagueId,
      season,
    });
  }

  /** GET /fixtures?team=&season=: todos los partidos del equipo en todas sus competiciones. */
  getTeamFixtures(
    teamApiId: number,
    season: number,
  ): Promise<ApiCallResult<ApiFixturesResponse>> {
    return this.request<ApiFixturesResponse>('/fixtures', {
      team: teamApiId,
      season,
    });
  }

  /** GET /fixtures/headtohead?h2h=a-b&last=N: últimos enfrentamientos en cualquier competición. */
  getHeadToHead(
    teamApiIdA: number,
    teamApiIdB: number,
    last: number,
  ): Promise<ApiCallResult<ApiFixturesResponse>> {
    return this.request<ApiFixturesResponse>('/fixtures/headtohead', {
      h2h: `${teamApiIdA}-${teamApiIdB}`,
      last,
    });
  }

  /** Solicitudes reales enviadas desde que arrancó el proceso (sin contar /status). */
  get realRequestCount(): number {
    return this.realRequests;
  }

  /** true si getLeague con esa caché respondería sin gastar una solicitud. */
  isLeagueCached(leagueId: number, maxAgeHours: number): Promise<boolean> {
    const { endpoint, params } = leagueQuery(leagueId);
    return this.hasFreshCache(endpoint, params, maxAgeHours);
  }

  /** true si getFixtures con esa caché respondería sin gastar una solicitud. */
  isFixturesCached(
    leagueId: number,
    season: number,
    maxAgeHours: number,
  ): Promise<boolean> {
    const { endpoint, params } = fixturesQuery(leagueId, season);
    return this.hasFreshCache(endpoint, params, maxAgeHours);
  }

  private async hasFreshCache(
    endpoint: string,
    params: Params,
    maxAgeHours: number,
  ): Promise<boolean> {
    if (maxAgeHours <= 0) return false;
    const count = await this.rawResponses.count({
      where: this.cacheWhere(endpoint, buildParamsKey(params), maxAgeHours),
    });
    return count > 0;
  }

  private cacheWhere(endpoint: string, paramsKey: string, maxAgeHours: number) {
    return {
      endpoint,
      paramsKey,
      hasErrors: false,
      fetchedAt: MoreThan(new Date(Date.now() - maxAgeHours * 3_600_000)),
    };
  }

  /**
   * Espera lo necesario para no pasar de requestsPerMinute en una ventana de 60 s.
   * Las llamadas se encolan para que dos pedidos simultáneos no se salten el límite.
   */
  private waitForSlot(): Promise<void> {
    const next = this.throttleQueue.then(async () => {
      const now = Date.now();
      while (
        this.recentCalls.length &&
        this.recentCalls[0] <= now - MINUTE_MS
      ) {
        this.recentCalls.shift();
      }
      if (this.recentCalls.length >= this.requestsPerMinute) {
        // Medio segundo de margen por diferencias de reloj con la API.
        const waitMs = this.recentCalls[0] + MINUTE_MS + 500 - now;
        this.logger.log(
          `Límite de ${this.requestsPerMinute} solicitudes por minuto: esperando ${Math.ceil(waitMs / 1000)} s`,
        );
        await new Promise((r) => setTimeout(r, waitMs));
        this.recentCalls.shift();
      }
      this.recentCalls.push(Date.now());
      this.realRequests++;
    });
    this.throttleQueue = next.catch(() => undefined);
    return next;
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
        where: this.cacheWhere(endpoint, paramsKey, maxAgeHours),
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

    await this.waitForSlot();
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
    if (remaining !== undefined && !isNaN(Number(remaining))) {
      this.lastHeaderRemaining = {
        value: Number(remaining),
        utcDay: new Date().toISOString().slice(0, 10),
      };
    }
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
