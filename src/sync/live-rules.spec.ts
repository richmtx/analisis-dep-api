import type { ApiFixtureItem } from '../api-football/models';
import {
  FixtureLiveState,
  WatchCandidate,
  isMeaningfulChange,
  lineupCheckDue,
  matchDataStatus,
  liveUpdate,
  liveWatchList,
  missingFromFeed,
  shouldPollLive,
} from './live-rules';

const NOW = new Date('2026-11-29T02:30:00Z');
const MIN = 60_000;
const at = (minutesFromNow: number) =>
  new Date(NOW.getTime() + minutesFromNow * MIN);
const fx = (
  id: number,
  statusShort: string,
  minutesFromNow: number,
): WatchCandidate => ({
  id,
  apiFootballId: 1000 + id,
  statusShort,
  kickoffAt: at(minutesFromNow),
});
const ids = (list: WatchCandidate[]) => list.map((f) => f.id);

describe('liveWatchList / shouldPollLive', () => {
  it('sin partidos en juego ni por empezar no se consulta', () => {
    const watch = liveWatchList(
      [fx(1, 'NS', 120), fx(2, 'FT', -150), fx(3, 'NS', 16)],
      NOW,
      15,
      4,
    );
    expect(watch).toEqual([]);
    expect(shouldPollLive(watch)).toBe(false);
  });

  it('empieza 15 minutos antes del inicio', () => {
    expect(ids(liveWatchList([fx(1, 'NS', 15)], NOW, 15, 4))).toEqual([1]);
    expect(ids(liveWatchList([fx(1, 'NS', 14)], NOW, 15, 4))).toEqual([1]);
    expect(ids(liveWatchList([fx(1, 'NS', 16)], NOW, 15, 4))).toEqual([]);
    expect(ids(liveWatchList([fx(1, 'TBD', 10)], NOW, 15, 4))).toEqual([1]);
  });

  it('sigue mientras la API lo tenga en juego, incluido el medio tiempo', () => {
    const watch = liveWatchList(
      [
        fx(1, '1H', -20),
        fx(2, 'HT', -50),
        fx(3, '2H', -80),
        fx(4, 'ET', -110),
        fx(5, 'P', -130),
      ],
      NOW,
      15,
      4,
    );
    expect(ids(watch)).toEqual([1, 2, 3, 4, 5]);
    expect(shouldPollLive(watch)).toBe(true);
  });

  it('un partido sin empezar cuya hora ya pasó se sigue vigilando (inicio retrasado)', () => {
    expect(ids(liveWatchList([fx(1, 'NS', -10)], NOW, 15, 4))).toEqual([1]);
  });

  it('deja de vigilar al terminar', () => {
    for (const s of ['FT', 'AET', 'PEN', 'PST', 'CANC', 'ABD']) {
      expect(liveWatchList([fx(1, s, -100)], NOW, 15, 4)).toEqual([]);
    }
  });

  it('ignora datos viejos: algo que empezó hace más de 4 h', () => {
    expect(liveWatchList([fx(1, '2H', -241)], NOW, 15, 4)).toEqual([]);
    expect(liveWatchList([fx(1, 'NS', -300)], NOW, 15, 4)).toEqual([]);
  });
});

describe('missingFromFeed', () => {
  it('los que estaban en juego y ya no vienen en el feed se piden por id', () => {
    const watch = [fx(1, '2H', -95), fx(2, '1H', -30), fx(3, 'NS', 5)];
    // El 2 sigue en el feed; el 1 desapareció (terminó); el 3 aún no empieza.
    expect(ids(missingFromFeed(watch, new Set([1002])))).toEqual([1]);
  });
});

describe('liveUpdate', () => {
  const live: FixtureLiveState = {
    statusShort: '2H',
    elapsed: 88,
    elapsedExtra: null,
    homeGoals: 2,
    awayGoals: 1,
    halftimeHome: 2,
    halftimeAway: 0,
    fulltimeHome: null,
    fulltimeAway: null,
    extratimeHome: null,
    extratimeAway: null,
    penaltyHome: null,
    penaltyAway: null,
  };
  const item = (
    short: string,
    elapsed: number | null,
    extra: number | null,
    goals: [number, number],
    fulltime: [number | null, number | null],
  ) =>
    ({
      fixture: { id: 1651506, status: { short: short, elapsed, extra } },
      goals: { home: goals[0], away: goals[1] },
      score: {
        halftime: { home: 2, away: 0 },
        fulltime: { home: fulltime[0], away: fulltime[1] },
        extratime: { home: null, away: null },
        penalty: { home: null, away: null },
      },
    }) as unknown as ApiFixtureItem;

  it('de en juego a terminado: estado, minuto, goles y marcador final', () => {
    const u = liveUpdate(live, item('FT', 90, 5, [2, 2], [2, 2]));
    expect(u.justFinished).toBe(true);
    expect(u.state).toMatchObject({
      statusShort: 'FT',
      elapsed: 90,
      elapsedExtra: 5,
      homeGoals: 2,
      awayGoals: 2,
      fulltimeHome: 2,
      fulltimeAway: 2,
    });
    expect(u.changed).toEqual(
      expect.arrayContaining([
        'statusShort',
        'elapsed',
        'elapsedExtra',
        'awayGoals',
        'fulltimeHome',
        'fulltimeAway',
      ]),
    );
    expect(u.changed).not.toContain('halftimeHome');
  });

  it('un gol en juego cambia el marcador pero no lo marca como terminado', () => {
    const u = liveUpdate(live, item('2H', 89, null, [3, 1], [null, null]));
    expect(u.justFinished).toBe(false);
    expect(u.changed).toEqual(['elapsed', 'homeGoals']);
  });

  it('sin cambios, nada que guardar', () => {
    const u = liveUpdate(live, item('2H', 88, null, [2, 1], [null, null]));
    expect(u.changed).toEqual([]);
    expect(u.justFinished).toBe(false);
  });

  it('un partido que ya estaba terminado no vuelve a contar como recién terminado', () => {
    const done = {
      ...live,
      statusShort: 'FT',
      fulltimeHome: 2,
      fulltimeAway: 2,
    };
    expect(
      liveUpdate(done, item('FT', 90, 5, [2, 2], [2, 2])).justFinished,
    ).toBe(false);
  });
});

describe('isMeaningfulChange', () => {
  it('solo el minuto no cuenta como cambio (no llena sync_runs)', () => {
    expect(isMeaningfulChange(['elapsed'])).toBe(false);
    expect(isMeaningfulChange(['elapsed', 'elapsedExtra'])).toBe(false);
    expect(isMeaningfulChange([])).toBe(false);
  });

  it('un gol o un cambio de estado sí', () => {
    expect(isMeaningfulChange(['elapsed', 'homeGoals'])).toBe(true);
    expect(isMeaningfulChange(['statusShort'])).toBe(true);
  });
});

describe('lineupCheckDue (alineaciones antes del inicio)', () => {
  const c = (
    statusShort: string,
    minutesToKickoff: number,
    lineups: number,
    lastCheckMinutesAgo: number | null,
  ) => ({
    statusShort,
    kickoffAt: at(minutesToKickoff),
    lineups,
    lastCheckAt: lastCheckMinutesAgo === null ? null : at(-lastCheckMinutesAgo),
  });
  const due = (x: ReturnType<typeof c>) => lineupCheckDue(x, NOW, 60, 15, 4);

  it('empieza 60 minutos antes del inicio', () => {
    expect(due(c('NS', 60, 0, null))).toBe(true);
    expect(due(c('NS', 61, 0, null))).toBe(false);
  });

  it('cada 15 minutos mientras no estén publicadas', () => {
    expect(due(c('NS', 40, 0, 14))).toBe(false);
    expect(due(c('NS', 40, 0, 15))).toBe(true);
  });

  it('se deja de buscar en cuanto están las dos', () => {
    expect(due(c('NS', 30, 2, 20))).toBe(false);
    expect(due(c('NS', 30, 1, 20))).toBe(true);
  });

  it('un partido en juego o terminado ya no se busca aquí (lo cubre la consulta en vivo)', () => {
    expect(due(c('1H', -10, 0, null))).toBe(false);
    expect(due(c('FT', -120, 0, null))).toBe(false);
  });

  it('un partido sin empezar con la hora pasada se sigue buscando, salvo dato viejo', () => {
    expect(due(c('NS', -20, 0, null))).toBe(true);
    expect(due(c('NS', -300, 0, null))).toBe(false);
  });
});

describe('matchDataStatus', () => {
  const t1 = new Date('2026-11-29T01:00:00Z');
  const t2 = new Date('2026-11-29T02:00:00Z');

  it('antes del inicio: pre_match con la hora de la última búsqueda', () => {
    expect(matchDataStatus('NS', null, t1)).toEqual({
      status: 'pre_match',
      updatedAt: t1,
    });
    expect(matchDataStatus('NS', null, null).updatedAt).toBeNull();
  });

  it('en juego: parcial', () => {
    expect(matchDataStatus('2H', null, t2)).toEqual({
      status: 'partial',
      updatedAt: t2,
    });
  });

  it('terminado sin la descarga definitiva: parcial', () => {
    expect(matchDataStatus('FT', null, t2).status).toBe('partial');
  });

  it('terminado con la descarga definitiva: final, con su hora', () => {
    expect(matchDataStatus('FT', t2, t1)).toEqual({
      status: 'final',
      updatedAt: t2,
    });
  });
});
