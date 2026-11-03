import { canReuseSaved, isPreMatch } from './reuse-rules';

const KICKOFF = new Date('2024-08-17T14:00:00Z');
const COMPUTED = new Date('2024-08-15T10:00:00.400Z');

const fixture = (statusShort: string) => ({ statusShort, kickoffAt: KICKOFF });

describe('canReuseSaved', () => {
  it.each(['FT', 'AET', 'PEN'])(
    'partido terminado (%s): siempre la reutiliza, aunque haya resultados nuevos',
    (status) => {
      const later = new Date('2024-08-20T00:00:00Z');
      expect(canReuseSaved(fixture(status), COMPUTED, later)).toBe(true);
    },
  );

  it('sin empezar y sin resultados de la liga: la reutiliza', () => {
    expect(canReuseSaved(fixture('NS'), COMPUTED, null)).toBe(true);
  });

  it('sin empezar y el último resultado es anterior al cálculo: la reutiliza', () => {
    const before = new Date('2024-08-15T09:59:59Z');
    expect(canReuseSaved(fixture('NS'), COMPUTED, before)).toBe(true);
  });

  it('sin empezar y se guardó un resultado después del cálculo: la vuelve a pedir', () => {
    const after = new Date('2024-08-16T18:00:00Z');
    expect(canReuseSaved(fixture('NS'), COMPUTED, after)).toBe(false);
  });

  it('un resultado con la misma marca de tiempo que el cálculo cuenta como nuevo', () => {
    const same = new Date(COMPUTED.getTime());
    expect(canReuseSaved(fixture('NS'), COMPUTED, same)).toBe(false);
  });

  it.each(['TBD', '1H', 'HT', 'PST'])(
    'no terminado (%s) con resultado nuevo: la vuelve a pedir',
    (status) => {
      const after = new Date('2024-08-16T18:00:00Z');
      expect(canReuseSaved(fixture(status), COMPUTED, after)).toBe(false);
    },
  );
});

describe('isPreMatch', () => {
  it('sin empezar y pedida antes del inicio: va a la bitácora', () => {
    expect(isPreMatch(fixture('NS'), COMPUTED)).toBe(true);
    expect(isPreMatch(fixture('TBD'), COMPUTED)).toBe(true);
  });

  it('pedida a la hora del inicio o después: no va', () => {
    expect(isPreMatch(fixture('NS'), KICKOFF)).toBe(false);
    expect(isPreMatch(fixture('NS'), new Date('2024-08-17T15:00:00Z'))).toBe(
      false,
    );
  });

  it.each(['1H', 'HT', 'FT', 'PST'])(
    'partido en estado %s: no va aunque la hora guardada sea futura',
    (status) => {
      expect(isPreMatch(fixture(status), COMPUTED)).toBe(false);
    },
  );
});
