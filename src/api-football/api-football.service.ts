import { HttpService } from '@nestjs/axios';
import { Injectable } from '@nestjs/common';
import { firstValueFrom } from 'rxjs';
import { ApiFootballEnvelope, ApiFootballStatus } from './api-football.types';

@Injectable()
export class ApiFootballService {
  constructor(private readonly http: HttpService) {}

  /** Estado de la cuenta y consumo del día. Esta llamada no cuenta contra el límite. */
  async getStatus(): Promise<ApiFootballStatus> {
    const { data } = await firstValueFrom(
      this.http.get<ApiFootballEnvelope<ApiFootballStatus | []>>('/status'),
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
}
