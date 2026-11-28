import { GroupableEntry, selectGroup } from './journal-groups';
import { MetricsGroup } from './journal-metrics';

const entry = (
  fixtureId: number,
  kickoffAt: string,
  metricsGroup: MetricsGroup,
  code: string,
): GroupableEntry => ({
  fixtureId: String(fixtureId),
  kickoffAt,
  metricsGroup,
  status: { code },
});

const ids = (entries: GroupableEntry[]) => entries.map((e) => e.fixtureId);

// Ahora: 2026-11-28. El aplazado (PST) tiene una fecha que ya pasó.
const ENTRIES: GroupableEntry[] = [
  entry(10, '2026-11-29T12:00:00.000Z', 'pending', 'NS'),
  entry(11, '2026-11-28T15:00:00.000Z', 'pending', 'NS'),
  entry(12, '2026-11-28T15:00:00.000Z', 'pending', 'NS'), // empata con 11
  entry(13, '2026-11-20T18:00:00.000Z', 'pending', 'PST'), // aplazado, fecha pasada
  entry(14, '2026-11-28T14:00:00.000Z', 'pending', '1H'), // en juego
  entry(15, '2026-12-05T18:00:00.000Z', 'pending', 'TBD'),
  entry(20, '2026-11-22T18:00:00.000Z', 'finished', 'FT'),
  entry(21, '2026-11-25T01:00:00.000Z', 'finished', 'PEN'),
  entry(22, '2026-11-23T18:00:00.000Z', 'excluded', 'ABD'),
  entry(23, '2026-11-25T01:00:00.000Z', 'excluded', 'AWD'), // empata con 21
];

describe('selectGroup', () => {
  describe('upcoming', () => {
    const upcoming = selectGroup(ENTRIES, 'upcoming');

    it('solo trae pendientes', () => {
      expect(upcoming.every((e) => e.metricsGroup === 'pending')).toBe(true);
      expect(upcoming).toHaveLength(6);
    });

    it('del más próximo al más lejano, fixtureId ascendente si empatan, aplazado al final', () => {
      expect(ids(upcoming)).toEqual(['14', '11', '12', '10', '15', '13']);
    });

    it('el aplazado va al final aunque su fecha sea la más antigua', () => {
      expect(upcoming.at(-1)?.status.code).toBe('PST');
    });

    it('varios aplazados quedan al final, ordenados entre sí por fecha', () => {
      const result = selectGroup(
        [
          entry(1, '2026-11-25T00:00:00.000Z', 'pending', 'PST'),
          entry(2, '2026-11-29T00:00:00.000Z', 'pending', 'NS'),
          entry(3, '2026-11-18T00:00:00.000Z', 'pending', 'PST'),
        ],
        'upcoming',
      );
      expect(ids(result)).toEqual(['2', '3', '1']);
    });
  });

  describe('finished', () => {
    const finished = selectGroup(ENTRIES, 'finished');

    it('trae terminados y excluidos, sin pendientes', () => {
      expect(ids(finished).sort()).toEqual(['20', '21', '22', '23']);
    });

    it('del más reciente al más antiguo, fixtureId descendente si empatan', () => {
      expect(ids(finished)).toEqual(['23', '21', '22', '20']);
    });

    it('los excluidos conservan su marca', () => {
      expect(
        finished
          .filter((e) => e.metricsGroup === 'excluded')
          .map((e) => e.status.code),
      ).toEqual(['AWD', 'ABD']);
    });
  });

  it('sin grupo: todos, del más reciente al más antiguo (como antes)', () => {
    const all = selectGroup(ENTRIES);
    expect(all).toHaveLength(ENTRIES.length);
    expect(ids(all)).toEqual([
      '15',
      '10',
      '12',
      '11',
      '14',
      '23',
      '21',
      '22',
      '20',
      '13',
    ]);
  });

  it('no modifica el arreglo de entrada', () => {
    const copy = [...ENTRIES];
    selectGroup(ENTRIES, 'upcoming');
    selectGroup(ENTRIES);
    expect(ENTRIES).toEqual(copy);
  });
});
