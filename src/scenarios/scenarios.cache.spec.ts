import { FixtureResultEvents } from '../football/fixture-result';
import { MAX_SCENARIO_ENTRIES, ScenarioCache } from './scenarios.cache';

const NOON_MX = new Date('2026-12-12T18:00:00Z'); // 12:00 en México

describe('ScenarioCache', () => {
  let events: FixtureResultEvents;
  let cache: ScenarioCache;

  beforeEach(() => {
    events = new FixtureResultEvents();
    cache = new ScenarioCache(events);
  });

  it('guarda por liga, variante y día', async () => {
    const load = jest.fn(() => Promise.resolve({ n: 1 }));
    const first = await cache.get(39, 'base', load, NOON_MX);
    const second = await cache.get(39, 'base', load, NOON_MX);
    expect(load).toHaveBeenCalledTimes(1);
    expect(first.fromCache).toBe(false);
    expect(second.fromCache).toBe(true);
    expect(second.computedAt).toBe(NOON_MX.toISOString());

    await cache.get(39, '1:home', load, NOON_MX);
    await cache.get(140, 'base', load, NOON_MX);
    expect(load).toHaveBeenCalledTimes(3);
  });

  it('al cambiar el día en México se vuelve a calcular', async () => {
    const load = jest.fn(() => Promise.resolve({}));
    await cache.get(39, 'base', load, new Date('2026-12-13T05:59:00Z')); // 12 dic, 23:59
    await cache.get(39, 'base', load, new Date('2026-12-13T06:00:00Z')); // 13 dic, 00:00
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('un resultado nuevo de la liga descarta su base y sus escenarios, no los de otras ligas', async () => {
    const load = jest.fn(() => Promise.resolve({}));
    await cache.get(39, 'base', load, NOON_MX);
    await cache.get(39, '1:home', load, NOON_MX);
    await cache.get(140, 'base', load, NOON_MX);
    expect(cache.size(39)).toBe(2);

    events.resultSaved(39);

    expect(cache.size(39)).toBe(0);
    expect(cache.size(140)).toBe(1);
    const again = await cache.get(39, 'base', load, NOON_MX);
    expect(again.fromCache).toBe(false);
    expect(load).toHaveBeenCalledTimes(4);
    expect((await cache.get(140, 'base', load, NOON_MX)).fromCache).toBe(true);
  });

  it('una simulación que estaba en curso al guardarse el resultado no se guarda', async () => {
    let resolveOld!: (v: Record<string, unknown>) => void;
    const old = new Promise<Record<string, unknown>>((r) => (resolveOld = r));
    const pending = cache.get(39, 'base', () => old, NOON_MX);

    events.resultSaved(39);
    // Una petición después del aviso no se une a la vieja.
    const fresh = cache.get(
      39,
      'base',
      () => Promise.resolve({ v: 'new' }),
      NOON_MX,
    );
    resolveOld({ v: 'old' });

    expect((await pending).data).toEqual({ v: 'old' });
    expect((await fresh).data).toEqual({ v: 'new' });
    const hit = await cache.get(
      39,
      'base',
      () => Promise.resolve({ v: 'x' }),
      NOON_MX,
    );
    expect(hit).toMatchObject({ fromCache: true, data: { v: 'new' } });
  });

  it('peticiones simultáneas comparten una sola llamada', async () => {
    const load = jest.fn(() => Promise.resolve({}));
    await Promise.all([
      cache.get(39, 'base', load, NOON_MX),
      cache.get(39, 'base', load, NOON_MX),
    ]);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('los errores no se guardan', async () => {
    await expect(
      cache.get(39, 'base', () => Promise.reject(new Error('caído')), NOON_MX),
    ).rejects.toThrow('caído');
    const ok = await cache.get(
      39,
      'base',
      () => Promise.resolve({ ok: 1 }),
      NOON_MX,
    );
    expect(ok.data).toEqual({ ok: 1 });
  });

  it('limita los escenarios guardados sin tirar la base', async () => {
    const load = () => Promise.resolve({});
    await cache.get(39, 'base', load, NOON_MX);
    for (let i = 0; i < MAX_SCENARIO_ENTRIES + 5; i++) {
      await cache.get(39, `${i}:home`, load, NOON_MX);
    }
    expect(cache.size(39)).toBe(MAX_SCENARIO_ENTRIES + 1);
    expect((await cache.get(39, 'base', load, NOON_MX)).fromCache).toBe(true);
  });
});
