import { FixtureResultEvents, isNewResult, isPlayed } from './fixture-result';

const state = (statusShort: string, h: number | null, a: number | null) => ({
  statusShort,
  homeGoals: h,
  awayGoals: a,
});

describe('isPlayed', () => {
  it('FT, AET, PEN, AWD y WO con marcador', () => {
    for (const s of ['FT', 'AET', 'PEN', 'AWD', 'WO']) {
      expect(isPlayed(state(s, 1, 0))).toBe(true);
    }
    expect(isPlayed(state('FT', null, null))).toBe(false);
    expect(isPlayed(state('2H', 1, 0))).toBe(false);
    expect(isPlayed(state('PST', null, null))).toBe(false);
  });
});

describe('isNewResult', () => {
  it('un partido que termina es resultado nuevo', () => {
    expect(isNewResult(state('2H', 1, 0), state('FT', 1, 0))).toBe(true);
    expect(isNewResult(state('NS', null, null), state('FT', 2, 2))).toBe(true);
    expect(isNewResult(null, state('FT', 0, 0))).toBe(true);
  });

  it('una corrección del marcador de un partido jugado también', () => {
    expect(isNewResult(state('FT', 1, 0), state('FT', 1, 1))).toBe(true);
    expect(isNewResult(state('FT', 1, 0), state('AWD', 3, 0))).toBe(true);
  });

  it('volver a guardar el mismo resultado, o un partido sin terminar, no', () => {
    expect(isNewResult(state('FT', 1, 0), state('FT', 1, 0))).toBe(false);
    expect(isNewResult(state('FT', 1, 0), state('AET', 1, 0))).toBe(false);
    expect(isNewResult(state('1H', 0, 0), state('2H', 1, 0))).toBe(false);
    expect(isNewResult(null, state('NS', null, null))).toBe(false);
  });
});

describe('FixtureResultEvents', () => {
  it('avisa a quien escucha y deja de avisar al darse de baja', () => {
    const events = new FixtureResultEvents();
    const seen: number[] = [];
    const off = events.onResultSaved((l) => seen.push(l));
    events.resultSaved(39);
    off();
    events.resultSaved(140);
    expect(seen).toEqual([39]);
  });

  it('un oyente que falla no impide avisar a los demás', () => {
    const events = new FixtureResultEvents();
    const seen: number[] = [];
    events.onResultSaved(() => {
      throw new Error('falla');
    });
    events.onResultSaved((l) => seen.push(l));
    events.resultSaved(39);
    expect(seen).toEqual([39]);
  });
});
