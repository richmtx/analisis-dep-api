import {
  TaskLock,
  checkQuota,
  delayUntilDailyRun,
  delayUntilNextRun,
  lastDailySlot,
  nextDailySlot,
  selectUpcomingFixtures,
} from './sync-rules';

const NOW = new Date('2026-11-27T18:00:00Z');
const H = 3_600_000;
const at = (hoursFromNow: number) => new Date(NOW.getTime() + hoursFromNow * H);
const fx = (id: number, statusShort: string, hoursFromNow: number) => ({
  id,
  statusShort,
  kickoffAt: at(hoursFromNow),
});

describe('selectUpcomingFixtures', () => {
  it('toma los NS y TBD que empiezan dentro de las próximas 48 horas', () => {
    const fixtures = [
      fx(1, 'NS', 1),
      fx(2, 'TBD', 30),
      fx(3, 'NS', 47.99),
      fx(4, 'NS', 48),
    ];
    expect(selectUpcomingFixtures(fixtures, NOW, 48).map((f) => f.id)).toEqual([
      1, 2, 3, 4,
    ]);
  });

  it('deja fuera los que empiezan después de la ventana', () => {
    const fixtures = [fx(1, 'NS', 48.01), fx(2, 'NS', 72)];
    expect(selectUpcomingFixtures(fixtures, NOW, 48)).toEqual([]);
  });

  it('deja fuera los que ya debieron empezar, aunque sigan en NS', () => {
    const fixtures = [fx(1, 'NS', -0.5), fx(2, 'NS', 0)];
    expect(selectUpcomingFixtures(fixtures, NOW, 48)).toEqual([]);
  });

  it('deja fuera los que no están sin empezar (en juego, terminados, aplazados)', () => {
    const fixtures = ['1H', 'HT', 'FT', 'PST', 'CANC', 'ABD'].map((s, i) =>
      fx(i, s, 5),
    );
    expect(selectUpcomingFixtures(fixtures, NOW, 48)).toEqual([]);
  });

  it('respeta el tamaño de ventana configurado', () => {
    const fixtures = [fx(1, 'NS', 10), fx(2, 'NS', 30)];
    expect(selectUpcomingFixtures(fixtures, NOW, 24).map((f) => f.id)).toEqual([
      1,
    ]);
  });
});

describe('checkQuota', () => {
  it('corre si quedan exactamente las mínimas', () => {
    expect(checkQuota(200, 200)).toEqual({ allowed: true });
  });

  it('corre si quedan de sobra', () => {
    expect(checkQuota(7467, 200).allowed).toBe(true);
  });

  it('no corre si queda una menos que el mínimo, y explica por qué', () => {
    const decision = checkQuota(199, 200);
    expect(decision.allowed).toBe(false);
    if (!decision.allowed) {
      expect(decision.reason).toContain('199');
      expect(decision.reason).toContain('200');
    }
  });

  it('no corre sin solicitudes', () => {
    expect(checkQuota(0, 200).allowed).toBe(false);
  });

  it('con mínimo 0 siempre corre', () => {
    expect(checkQuota(0, 0).allowed).toBe(true);
  });
});

describe('TaskLock', () => {
  /** Promesa que se resuelve desde fuera, para tener una tarea "en curso". */
  function deferred() {
    let resolve!: () => void;
    let reject!: (e: Error) => void;
    const promise = new Promise<void>((res, rej) => {
      resolve = res;
      reject = rej;
    });
    return { promise, resolve, reject };
  }

  it('no deja correr una segunda sincronización mientras la primera sigue', async () => {
    const lock = new TaskLock();
    const gate = deferred();
    const fn = jest.fn(() => gate.promise.then(() => 'primera'));

    const first = lock.run(fn);
    expect(lock.isRunning).toBe(true);
    expect(lock.runningSince).toBeInstanceOf(Date);

    const second = await lock.run(fn);
    expect(second).toEqual({ ran: false });
    expect(fn).toHaveBeenCalledTimes(1);

    gate.resolve();
    await expect(first).resolves.toEqual({ ran: true, value: 'primera' });
    expect(lock.isRunning).toBe(false);
  });

  it('dos llamadas simultáneas: solo una ejecuta', async () => {
    const lock = new TaskLock();
    const gate = deferred();
    const fn = jest.fn(() => gate.promise);
    const results = Promise.all([lock.run(fn), lock.run(fn), lock.run(fn)]);
    gate.resolve();
    const ran = (await results).filter((r) => r.ran);
    expect(ran).toHaveLength(1);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('se puede volver a correr al terminar la anterior', async () => {
    const lock = new TaskLock();
    await lock.run(() => Promise.resolve(1));
    await expect(lock.run(() => Promise.resolve(2))).resolves.toEqual({
      ran: true,
      value: 2,
    });
  });

  it('libera el candado aunque la tarea falle', async () => {
    const lock = new TaskLock();
    await expect(
      lock.run(() => Promise.reject(new Error('sin red'))),
    ).rejects.toThrow('sin red');
    expect(lock.isRunning).toBe(false);
    await expect(lock.run(() => Promise.resolve('ok'))).resolves.toEqual({
      ran: true,
      value: 'ok',
    });
  });
});

describe('delayUntilNextRun', () => {
  const THREE_H = 3 * H;

  it('nunca corrió: ahora', () => {
    expect(delayUntilNextRun(null, THREE_H, NOW)).toBe(0);
  });

  it('última hace más del intervalo (computadora apagada): ahora', () => {
    expect(delayUntilNextRun(at(-10), THREE_H, NOW)).toBe(0);
  });

  it('última hace exactamente el intervalo: ahora', () => {
    expect(delayUntilNextRun(at(-3), THREE_H, NOW)).toBe(0);
  });

  it('última hace una hora: faltan dos', () => {
    expect(delayUntilNextRun(at(-1), THREE_H, NOW)).toBe(2 * H);
  });
});

describe('tarea diaria (hora de México, UTC-6 sin horario de verano)', () => {
  const TZ = 'America/Mexico_City';
  // 5:00 en México = 11:00 UTC.

  it('lastDailySlot y nextDailySlot alrededor de la hora', () => {
    const before = new Date('2026-11-27T10:59:00Z'); // 4:59 México
    expect(lastDailySlot(before, 5, TZ).toISOString()).toBe(
      '2026-11-26T11:00:00.000Z',
    );
    expect(nextDailySlot(before, 5, TZ).toISOString()).toBe(
      '2026-11-27T11:00:00.000Z',
    );
    const after = new Date('2026-11-27T11:00:00Z'); // 5:00 México en punto
    expect(lastDailySlot(after, 5, TZ).toISOString()).toBe(
      '2026-11-27T11:00:00.000Z',
    );
    expect(nextDailySlot(after, 5, TZ).toISOString()).toBe(
      '2026-11-28T11:00:00.000Z',
    );
  });

  it('usa el día de México aunque en UTC ya sea el día siguiente', () => {
    const now = new Date('2026-11-28T03:00:00Z'); // 27 nov, 21:00 México
    expect(nextDailySlot(now, 5, TZ).toISOString()).toBe(
      '2026-11-28T11:00:00.000Z',
    );
  });

  it('nunca corrió: ahora', () => {
    expect(
      delayUntilDailyRun(null, 5, TZ, new Date('2026-11-27T18:00:00Z')),
    ).toBe(0);
  });

  it('la de hoy ya corrió: espera a mañana', () => {
    const now = new Date('2026-11-27T18:00:00Z');
    expect(
      delayUntilDailyRun(new Date('2026-11-27T11:00:05Z'), 5, TZ, now),
    ).toBe(17 * H);
  });

  it('la computadora estuvo apagada a la hora: corre al arrancar', () => {
    const now = new Date('2026-11-27T18:00:00Z');
    expect(
      delayUntilDailyRun(new Date('2026-11-26T11:00:05Z'), 5, TZ, now),
    ).toBe(0);
  });

  it('una corrida manual después de la hora cuenta como la de hoy', () => {
    const now = new Date('2026-11-28T02:00:00Z'); // 27 nov, 20:00 México
    expect(
      delayUntilDailyRun(new Date('2026-11-28T01:00:00Z'), 5, TZ, now),
    ).toBe(9 * H);
  });
});
