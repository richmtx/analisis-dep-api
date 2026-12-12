import {
  MEXICO_TZ,
  localDateTimeOf,
  utcRangeForLocalDay,
} from './timezone.util';

/** Día en hora de México al que pertenece un instante UTC, según utcRangeForLocalDay. */
function inMexicoDay(iso: string, day: string): boolean {
  const { start, end } = utcRangeForLocalDay(day, MEXICO_TZ);
  const t = new Date(iso).getTime();
  return t >= start.getTime() && t < end.getTime();
}

describe('utcRangeForLocalDay (America/Mexico_City)', () => {
  it('desde 2023 el día de México va de 06:00 a 06:00 UTC', () => {
    expect(utcRangeForLocalDay('2024-08-17', MEXICO_TZ)).toEqual({
      start: new Date('2024-08-17T06:00:00Z'),
      end: new Date('2024-08-18T06:00:00Z'),
    });
  });

  it('un partido europeo temprano (11:30 UTC) cae el mismo día en México', () => {
    expect(inMexicoDay('2024-08-17T11:30:00Z', '2024-08-17')).toBe(true);
  });

  it('un partido antes de las 06:00 UTC cae el día anterior en México', () => {
    expect(inMexicoDay('2024-08-17T03:00:00Z', '2024-08-16')).toBe(true);
    expect(inMexicoDay('2024-08-17T03:00:00Z', '2024-08-17')).toBe(false);
  });

  it('en 2022 México aún tenía horario de verano (UTC-5)', () => {
    expect(utcRangeForLocalDay('2022-08-13', MEXICO_TZ).start).toEqual(
      new Date('2022-08-13T05:00:00Z'),
    );
  });
});

describe('localDateTimeOf (America/Mexico_City)', () => {
  it('fecha, hora e ISO con desfase en hora de México', () => {
    expect(
      localDateTimeOf(new Date('2026-12-13T14:00:00Z'), MEXICO_TZ),
    ).toEqual({
      date: '2026-12-13',
      time: '08:00',
      iso: '2026-12-13T08:00:00-06:00',
    });
  });

  it('antes de las 06:00 UTC cae el día anterior', () => {
    expect(
      localDateTimeOf(new Date('2026-12-13T03:30:00Z'), MEXICO_TZ),
    ).toMatchObject({ date: '2026-12-12', time: '21:30' });
  });

  it('en 2022 con horario de verano el desfase es -05:00', () => {
    expect(
      localDateTimeOf(new Date('2022-08-13T17:00:00Z'), MEXICO_TZ).iso,
    ).toBe('2022-08-13T12:00:00-05:00');
  });
});
