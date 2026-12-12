import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { FixtureResultEvents } from '../football/fixture-result';
import { MEXICO_TZ, localDateOf } from '../football/timezone.util';

type Json = Record<string, unknown>;

/** Escenarios guardados como máximo (la simulación base de cada liga no cuenta). */
export const MAX_SCENARIO_ENTRIES = 300;

export const BASE_VARIANT = 'base';

interface Entry {
  league: number;
  data: Json;
  at: number;
}

export interface CachedResult {
  data: Json;
  fromCache: boolean;
  /** Cuándo se calculó (ISO, UTC). */
  computedAt: string;
}

/**
 * Simulaciones del servicio de modelos en caché por liga y día (hora de
 * México): la base y cada combinación de resultados fijados. Al cambiar el día
 * se descarta todo. Cuando se guarda un resultado nuevo de una liga se
 * descartan sus entradas, y una petición que ya estaba en curso no se guarda
 * (pudo leer la base antes del resultado). Los errores no se guardan.
 */
@Injectable()
export class ScenarioCache implements OnModuleDestroy {
  private readonly logger = new Logger(ScenarioCache.name);
  private day: string | null = null;
  private readonly entries = new Map<string, Entry>();
  private readonly inFlight = new Map<string, Promise<Entry>>();
  /** Sube cada vez que se invalida la liga. */
  private readonly generation = new Map<number, number>();
  private readonly unsubscribe: () => void;

  constructor(events: FixtureResultEvents) {
    this.unsubscribe = events.onResultSaved((league) =>
      this.invalidate(league),
    );
  }

  onModuleDestroy(): void {
    this.unsubscribe();
  }

  async get(
    league: number,
    variant: string,
    load: () => Promise<Json>,
    now = new Date(),
  ): Promise<CachedResult> {
    const day = localDateOf(now, MEXICO_TZ);
    if (day !== this.day) {
      this.entries.clear();
      this.day = day;
    }
    const key = `${league}|${day}|${variant}`;
    const hit = this.entries.get(key);
    if (hit) return toResult(hit, true);

    const gen = this.generation.get(league) ?? 0;
    // La generación va en la llave: tras invalidar no se reutiliza una petición vieja.
    const flightKey = `${key}|${gen}`;
    let running = this.inFlight.get(flightKey);
    if (!running) {
      running = load()
        .then((data): Entry => {
          const entry = { league, data, at: now.getTime() };
          if ((this.generation.get(league) ?? 0) === gen && this.day === day) {
            this.entries.set(key, entry);
            this.evict();
          }
          return entry;
        })
        .finally(() => this.inFlight.delete(flightKey));
      this.inFlight.set(flightKey, running);
    }
    return toResult(await running, false);
  }

  /** Descarta la simulación base y los escenarios de la liga. */
  invalidate(league: number): void {
    this.generation.set(league, (this.generation.get(league) ?? 0) + 1);
    let removed = 0;
    for (const [key, e] of this.entries) {
      if (e.league === league) {
        this.entries.delete(key);
        removed++;
      }
    }
    this.logger.log(
      `Resultado nuevo de la liga ${league}: se descartan ${removed} simulaciones en caché`,
    );
  }

  /** Entradas guardadas de una liga (para pruebas y diagnóstico). */
  size(league?: number): number {
    if (league === undefined) return this.entries.size;
    return [...this.entries.values()].filter((e) => e.league === league).length;
  }

  private evict(): void {
    const scenarios = [...this.entries.keys()].filter(
      (k) => !k.endsWith(`|${BASE_VARIANT}`),
    );
    // Map conserva el orden de inserción: se van los más viejos.
    for (const key of scenarios.slice(
      0,
      Math.max(0, scenarios.length - MAX_SCENARIO_ENTRIES),
    )) {
      this.entries.delete(key);
    }
  }
}

function toResult(e: Entry, fromCache: boolean): CachedResult {
  return {
    data: e.data,
    fromCache,
    computedAt: new Date(e.at).toISOString(),
  };
}
