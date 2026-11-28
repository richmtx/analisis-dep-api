import {
  OddsBookmakerRef,
  chooseMarket,
  extractH2h,
  latestCaptureBefore,
  removeMargin,
} from './market';

const book = (
  key: string,
  home: number,
  draw: number,
  away: number,
  drawName = 'Draw',
): OddsBookmakerRef => ({
  key,
  title: key,
  markets: [
    {
      key: 'h2h',
      last_update: '2026-11-27T10:00:00Z',
      outcomes: [
        { name: 'Everton', price: home },
        { name: 'Liverpool', price: away },
        { name: drawName, price: draw },
      ],
    },
  ],
});

describe('latestCaptureBefore', () => {
  const kickoff = new Date('2026-11-29T12:00:00Z');
  const snap = (id: number, iso: string) => ({ id, capturedAt: new Date(iso) });
  const snaps = [
    snap(1, '2026-11-27T11:00:00Z'),
    snap(2, '2026-11-28T11:00:00Z'),
    snap(3, '2026-11-29T11:00:00Z'), // una hora antes del inicio
    snap(4, '2026-11-29T12:00:00Z'), // justo al inicio
    snap(5, '2026-11-29T13:00:00Z'), // en vivo
  ];

  it('toma la última captura hecha antes del inicio', () => {
    expect(latestCaptureBefore(snaps, kickoff)?.id).toBe(3);
  });

  it('una captura justo a la hora de inicio ya no cuenta', () => {
    expect(latestCaptureBefore([snaps[3], snaps[4]], kickoff)).toBeNull();
  });

  it('no depende del orden de entrada', () => {
    expect(latestCaptureBefore([...snaps].reverse(), kickoff)?.id).toBe(3);
  });

  it('con un corte anterior (momento de la predicción) usa la vigente entonces', () => {
    expect(
      latestCaptureBefore(snaps, new Date('2026-11-28T20:00:00Z'))?.id,
    ).toBe(2);
  });

  it('sin capturas previas devuelve null', () => {
    expect(
      latestCaptureBefore(snaps, new Date('2026-11-27T10:00:00Z')),
    ).toBeNull();
    expect(latestCaptureBefore([], kickoff)).toBeNull();
  });
});

describe('extractH2h', () => {
  it('reconoce el empate como el tercer resultado, se llame como se llame', () => {
    expect(
      extractH2h(book('x', 3.1, 3.4, 2.3, 'Tie'), 'Everton', 'Liverpool')
        ?.prices,
    ).toEqual({ home: 3.1, draw: 3.4, away: 2.3 });
  });

  it('null si falta un resultado o el mercado h2h', () => {
    const incomplete: OddsBookmakerRef = {
      key: 'x',
      title: 'x',
      markets: [
        {
          key: 'h2h',
          outcomes: [
            { name: 'Everton', price: 3 },
            { name: 'Liverpool', price: 2 },
          ],
        },
      ],
    };
    expect(extractH2h(incomplete, 'Everton', 'Liverpool')).toBeNull();
    expect(
      extractH2h({ key: 'x', title: 'x', markets: [] }, 'Everton', 'Liverpool'),
    ).toBeNull();
  });
});

describe('removeMargin', () => {
  it('normaliza las probabilidades implícitas para que sumen 1', () => {
    const { probabilities: p, margin } = removeMargin({
      home: 2.0,
      draw: 4.0,
      away: 4.0,
    });
    expect(margin).toBeCloseTo(0, 10);
    expect(p).toEqual({ home: 0.5, draw: 0.25, away: 0.25 });
  });

  it('con margen, las probabilidades siguen sumando 1', () => {
    const { probabilities: p, margin } = removeMargin({
      home: 1.9,
      draw: 3.5,
      away: 4.2,
    });
    expect(margin).toBeGreaterThan(0);
    expect(p.home + p.draw + p.away).toBeCloseTo(1, 12);
  });
});

describe('chooseMarket', () => {
  it('prefiere Pinnacle si la trae', () => {
    const m = chooseMarket(
      [book('unibet_nl', 3.0, 3.3, 2.2), book('pinnacle', 3.2, 3.5, 2.3)],
      'Everton',
      'Liverpool',
      'pinnacle',
    );
    expect(m).toMatchObject({
      bookmaker: 'pinnacle',
      odds: { home: 3.2, draw: 3.5, away: 2.3 },
      bookmakers: ['pinnacle'],
    });
  });

  it('sin Pinnacle, promedia las cuotas de las casas disponibles', () => {
    const m = chooseMarket(
      [book('unibet_nl', 3.0, 3.2, 2.2), book('betsson', 3.2, 3.4, 2.4)],
      'Everton',
      'Liverpool',
      'pinnacle',
    );
    expect(m?.bookmaker).toBe('average');
    expect(m?.bookmakers).toEqual(['betsson', 'unibet_nl']);
    expect(m?.odds.home).toBeCloseTo(3.1);
    expect(m?.odds.draw).toBeCloseTo(3.3);
    expect(m?.odds.away).toBeCloseTo(2.3);
  });

  it('sin casas con h2h devuelve null', () => {
    expect(chooseMarket([], 'Everton', 'Liverpool', 'pinnacle')).toBeNull();
  });
});
