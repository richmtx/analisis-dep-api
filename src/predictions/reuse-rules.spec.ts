import {
  TARGET_SCHEMA_VERSION,
  canReuseSaved,
  isPreMatch,
  needsSchemaRefresh,
  requiredSchemaVersion,
} from './reuse-rules';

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

describe('needsSchemaRefresh / requiredSchemaVersion', () => {
  it('una predicción guardada sin versión (o con la 1) se vuelve a pedir', () => {
    expect(needsSchemaRefresh(null, 2)).toBe(true);
    expect(needsSchemaRefresh(1, 2)).toBe(true);
    expect(needsSchemaRefresh(2, 2)).toBe(false);
    expect(needsSchemaRefresh(3, 2)).toBe(false);
  });

  it('se exige la 3, salvo que el servicio en funcionamiento responda con una menor', () => {
    expect(TARGET_SCHEMA_VERSION).toBe(3);
    expect(requiredSchemaVersion(null)).toBe(3);
    expect(requiredSchemaVersion(3)).toBe(3);
    expect(requiredSchemaVersion(4)).toBe(3);
    // Servicio en la 2: se aceptan las guardadas en la 2 (no se piden en cada consulta).
    expect(requiredSchemaVersion(2)).toBe(2);
    expect(needsSchemaRefresh(2, requiredSchemaVersion(2))).toBe(false);
    // Servicio en la 3: las guardadas en la 2 se vuelven a pedir para traer extra_markets.
    expect(needsSchemaRefresh(2, requiredSchemaVersion(3))).toBe(true);
    // Servicio viejo: no se pide lo mismo en cada consulta.
    expect(requiredSchemaVersion(1)).toBe(1);
    expect(needsSchemaRefresh(1, requiredSchemaVersion(1))).toBe(false);
  });
});
