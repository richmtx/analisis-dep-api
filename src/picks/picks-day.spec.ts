import { isInPicksDay, picksDay } from './picks-day';

describe('picksDay: la fecha es la de México, no la UTC', () => {
  it('el día va de medianoche a medianoche en hora de México (UTC−6)', () => {
    const d = picksDay('2026-11-29');
    expect(d.timeZone).toBe('America/Mexico_City');
    expect(d.start.toISOString()).toBe('2026-11-29T06:00:00.000Z');
    expect(d.end.toISOString()).toBe('2026-11-30T06:00:00.000Z');
  });

  it('un partido a las 21:00 de México (03:00 UTC del día siguiente) es del día en México', () => {
    const day = picksDay('2026-11-29');
    const kickoff = new Date('2026-11-30T03:00:00Z');
    expect(isInPicksDay(kickoff, day)).toBe(true);
    // En UTC sería del 30: no debe aparecer en el 30.
    expect(isInPicksDay(kickoff, picksDay('2026-11-30'))).toBe(false);
  });

  it('un partido a las 02:00 UTC del 29 (20:00 del 28 en México) no es del 29', () => {
    const kickoff = new Date('2026-11-29T02:00:00Z');
    expect(isInPicksDay(kickoff, picksDay('2026-11-29'))).toBe(false);
    expect(isInPicksDay(kickoff, picksDay('2026-11-28'))).toBe(true);
  });

  it('los límites: medianoche de México entra; la siguiente medianoche no', () => {
    const day = picksDay('2026-11-29');
    expect(isInPicksDay(new Date('2026-11-29T06:00:00Z'), day)).toBe(true);
    expect(isInPicksDay(new Date('2026-11-29T05:59:59Z'), day)).toBe(false);
    expect(isInPicksDay(new Date('2026-11-30T06:00:00Z'), day)).toBe(false);
  });

  it('sin fecha: hoy en México, aunque en UTC ya sea mañana', () => {
    // 29 de noviembre a las 23:30 en México = 30 de noviembre 05:30 UTC.
    const now = new Date('2026-11-30T05:30:00Z');
    expect(picksDay(undefined, now).date).toBe('2026-11-29');
    expect(picksDay(undefined, new Date('2026-11-30T06:30:00Z')).date).toBe(
      '2026-11-30',
    );
  });

  it('fechas de 2022 con horario de verano (UTC−5) también se respetan', () => {
    const d = picksDay('2022-07-01');
    expect(d.start.toISOString()).toBe('2022-07-01T05:00:00.000Z');
  });
});
