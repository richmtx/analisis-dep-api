import { HttpService } from '@nestjs/axios';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AxiosResponse, isAxiosError } from 'axios';
import { firstValueFrom } from 'rxjs';
import { OddsApiConfig } from '../config/configuration';
import { OddsBookmakerRef } from './market';

/** Créditos según los encabezados x-requests-*; null si no vinieron. */
export interface OddsQuota {
  /** x-requests-remaining: créditos que quedan hasta que se reinicie la cuota. */
  remaining: number | null;
  /** x-requests-used: créditos usados desde el último reinicio. */
  used: number | null;
  /** x-requests-last: lo que costó esta llamada. */
  last: number | null;
}

export interface OddsApiSport {
  key: string;
  group: string;
  title: string;
  active: boolean;
}

/** Elemento de GET /v4/sports/{sport}/odds. */
export interface OddsApiEvent {
  id: string;
  sport_key: string;
  commence_time: string;
  home_team: string;
  away_team: string;
  bookmakers: OddsBookmakerRef[];
}

export interface OddsApiResult<T> {
  data: T;
  quota: OddsQuota;
  httpStatus: number;
}

/** The Odds API no respondió o respondió con error. */
export class OddsApiError extends Error {}

/**
 * Cliente de The Odds API v4. La key va en el encabezado x-api-key (opción
 * documentada) para que no aparezca en URLs ni en logs.
 */
@Injectable()
export class OddsApiClient {
  private readonly config: OddsApiConfig;

  constructor(
    private readonly http: HttpService,
    config: ConfigService,
  ) {
    this.config = config.getOrThrow<OddsApiConfig>('oddsApi');
  }

  get region(): string {
    return this.config.region;
  }

  /** GET /sports. No gasta créditos; sirve para leer los encabezados de cuota. */
  getSports(): Promise<OddsApiResult<OddsApiSport[]>> {
    return this.get<OddsApiSport[]>('/sports');
  }

  /** GET /sports/{sport}/odds con h2h, una región y cuotas decimales: 1 crédito. */
  getOdds(sportKey: string): Promise<OddsApiResult<OddsApiEvent[]>> {
    return this.get<OddsApiEvent[]>(
      `/sports/${sportKey}/odds`,
      this.oddsParams(),
    );
  }

  oddsParams(): Record<string, string> {
    return {
      regions: this.config.region,
      markets: 'h2h',
      oddsFormat: 'decimal',
      dateFormat: 'iso',
    };
  }

  private async get<T>(
    path: string,
    params: Record<string, string> = {},
  ): Promise<OddsApiResult<T>> {
    if (!this.config.key) {
      throw new OddsApiError('ODDS_API_KEY no está configurada en .env');
    }
    let res: AxiosResponse<T>;
    try {
      res = await firstValueFrom(
        this.http.get<T>(path, {
          params,
          headers: { 'x-api-key': this.config.key },
        }),
      );
    } catch (err) {
      if (isAxiosError<{ message?: string; error_code?: string }>(err)) {
        if (err.response) {
          const body = err.response.data;
          const detail = body?.message ?? JSON.stringify(body);
          throw new OddsApiError(
            `The Odds API ${path} respondió HTTP ${err.response.status}: ${detail}`,
          );
        }
        throw new OddsApiError(
          `The Odds API ${path} sin respuesta (${err.code ?? err.message})`,
        );
      }
      throw err;
    }
    return { data: res.data, quota: readQuota(res), httpStatus: res.status };
  }
}

function readQuota(res: AxiosResponse<unknown>): OddsQuota {
  const num = (name: string): number | null => {
    const v = res.headers[name] as string | undefined;
    return v === undefined || v === '' || isNaN(Number(v)) ? null : Number(v);
  };
  return {
    remaining: num('x-requests-remaining'),
    used: num('x-requests-used'),
    last: num('x-requests-last'),
  };
}
