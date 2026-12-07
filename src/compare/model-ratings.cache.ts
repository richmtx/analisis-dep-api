import { Injectable, Logger } from '@nestjs/common';
import { MEXICO_TZ, localDateOf } from '../football/timezone.util';
import { ModelServiceClient } from '../predictions/model-service.client';

type Json = Record<string, unknown>;

/** Tras un error, la misma llave no se vuelve a pedir durante este tiempo. */
export const MODEL_RETRY_MS = 60 * 1000;

interface Entry {
  data: Json | null;
  error: string | null;
  at: number;
}

export interface RatingsResult {
  /** Día (hora de México) con el que se pidió: la fecha de corte del modelo. */
  date: string;
  ratings: Json | null;
  ratingsError: string | null;
  history: Json | null;
  historyError: string | null;
}

/**
 * /ratings y /ratings/history del servicio de modelos en caché por liga y día
 * (hora de México); la historia, además, por par de equipos. Al cambiar el día
 * se descarta lo anterior. Los errores se recuerdan un minuto para no insistir
 * en cada petición mientras el servicio está caído.
 */
@Injectable()
export class ModelRatingsCache {
  private readonly logger = new Logger(ModelRatingsCache.name);
  private day: string | null = null;
  private readonly entries = new Map<string, Entry>();
  private readonly inFlight = new Map<string, Promise<Entry>>();

  constructor(private readonly client: ModelServiceClient) {}

  async get(
    league: number,
    teamApiIds: [number, number],
    now = new Date(),
  ): Promise<RatingsResult> {
    const date = localDateOf(now, MEXICO_TZ);
    if (date !== this.day) {
      this.entries.clear();
      this.day = date;
    }
    const pair = [...teamApiIds].sort((a, b) => a - b);
    const [ratings, history] = await Promise.all([
      this.fetch(`ratings|${league}|${date}`, now, () =>
        this.client.getRatings(league, date),
      ),
      this.fetch(`history|${league}|${date}|${pair.join(',')}`, now, () =>
        this.client.getRatingsHistory(league, pair),
      ),
    ]);
    return {
      date,
      ratings: ratings.data,
      ratingsError: ratings.error,
      history: history.data,
      historyError: history.error,
    };
  }

  private async fetch(
    key: string,
    now: Date,
    load: () => Promise<Json>,
  ): Promise<Entry> {
    const cached = this.entries.get(key);
    if (cached && (cached.data || now.getTime() - cached.at < MODEL_RETRY_MS)) {
      return cached;
    }
    const running = this.inFlight.get(key);
    if (running) return running;
    const p = load()
      .then((data): Entry => ({ data, error: null, at: now.getTime() }))
      .catch((err: unknown): Entry => {
        const error = err instanceof Error ? err.message : String(err);
        this.logger.warn(`Servicio de modelos (${key}): ${error}`);
        return { data: null, error, at: now.getTime() };
      })
      .then((e) => {
        this.entries.set(key, e);
        this.inFlight.delete(key);
        return e;
      });
    this.inFlight.set(key, p);
    return p;
  }
}
