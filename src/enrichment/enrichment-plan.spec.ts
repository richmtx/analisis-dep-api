import { Mutex } from '../sync/sync-rules';
import {
  RequestBudget,
  availableBudget,
  estimateRequests,
  needsHeadToHeadRefresh,
  needsTeamSeasonFetch,
} from './enrichment-plan';

describe('estimateRequests', () => {
  it('una solicitud por cada 20 partidos, por equipo-temporada y por par', () => {
    expect(
      estimateRequests(
        { detailsFixtures: 9165, teamSeasons: 228, headToHeadPairs: 43 },
        60,
      ),
    ).toEqual({
      details: 459,
      teamFixtures: 228,
      headToHead: 43,
      competitionLookups: 60,
      total: 790,
    });
  });
});

describe('presupuesto', () => {
  it('deja libre la reserva diaria', () => {
    expect(availableBudget(7440, 1000)).toBe(6440);
    expect(availableBudget(900, 1000)).toBe(0);
  });

  it('no deja pasar del presupuesto', () => {
    const b = new RequestBudget(10);
    expect(b.canSpend(9, 1)).toBe(true);
    expect(b.canSpend(10, 1)).toBe(false);
    expect(b.canSpend(4, 6)).toBe(true);
    expect(b.canSpend(5, 6)).toBe(false);
  });
});

describe('caché del historial entre equipos', () => {
  const fetchedAt = new Date('2026-11-20T00:00:00Z');

  it('se pide si nunca se ha pedido', () => {
    expect(needsHeadToHeadRefresh(null, null)).toBe(true);
  });

  it('no se vuelve a pedir si no hubo un enfrentamiento nuevo', () => {
    expect(
      needsHeadToHeadRefresh(fetchedAt, new Date('2026-10-01T00:00:00Z')),
    ).toBe(false);
    expect(needsHeadToHeadRefresh(fetchedAt, null)).toBe(false);
  });

  it('se vuelve a pedir si se jugó uno después', () => {
    expect(
      needsHeadToHeadRefresh(fetchedAt, new Date('2026-11-23T01:00:00Z')),
    ).toBe(true);
  });
});

describe('partidos de cada equipo por temporada', () => {
  const now = new Date('2026-11-28T12:00:00Z');

  it('la temporada actual se refresca cada 24 h; la anterior, una sola vez', () => {
    const yesterday = new Date('2026-11-27T11:00:00Z');
    const recent = new Date('2026-11-28T06:00:00Z');
    expect(needsTeamSeasonFetch(null, true, 24, now)).toBe(true);
    expect(needsTeamSeasonFetch(yesterday, true, 24, now)).toBe(true);
    expect(needsTeamSeasonFetch(recent, true, 24, now)).toBe(false);
    expect(needsTeamSeasonFetch(null, false, 24, now)).toBe(true);
    expect(needsTeamSeasonFetch(yesterday, false, 24, now)).toBe(false);
  });
});

describe('Mutex', () => {
  it('una tarea espera a que termine la otra', async () => {
    const m = new Mutex();
    const order: string[] = [];
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const a = m.runExclusive(async () => {
      order.push('a:inicio');
      await gate;
      order.push('a:fin');
    });
    const b = m.runExclusive(() => {
      order.push('b');
      return Promise.resolve();
    });
    await Promise.resolve();
    expect(order).toEqual(['a:inicio']);
    release();
    await Promise.all([a, b]);
    expect(order).toEqual(['a:inicio', 'a:fin', 'b']);
  });

  it('si una tarea falla, la siguiente igual corre', async () => {
    const m = new Mutex();
    await expect(
      m.runExclusive(() => Promise.reject(new Error('x'))),
    ).rejects.toThrow('x');
    await expect(m.runExclusive(() => Promise.resolve(1))).resolves.toBe(1);
  });
});
