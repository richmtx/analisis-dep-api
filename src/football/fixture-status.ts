/** Estados de partido terminado en API-Football. */
export const FINISHED_STATUSES = ['FT', 'AET', 'PEN'] as const;

/** Estados de partido que no ha empezado: NS = sin iniciar, TBD = hora por definir. */
export const NOT_STARTED_STATUSES = ['NS', 'TBD'] as const;

export function isFinished(statusShort: string): boolean {
  return (FINISHED_STATUSES as readonly string[]).includes(statusShort);
}

export function isNotStarted(statusShort: string): boolean {
  return (NOT_STARTED_STATUSES as readonly string[]).includes(statusShort);
}

/** Estados en juego: primer tiempo, medio tiempo, segundo tiempo, tiempo extra, descanso, penales, interrumpido. */
export const LIVE_STATUSES = [
  '1H',
  'HT',
  '2H',
  'ET',
  'BT',
  'P',
  'INT',
  'LIVE',
] as const;

/**
 * scheduled: por jugar. live: en juego. finished: terminado (FT, AET, PEN).
 * suspended: suspendido (ABD, SUSP). postponed: aplazado. cancelled: cancelado.
 * awarded: resultado adjudicado por la mesa (AWD, WO).
 */
export type FixtureState =
  | 'scheduled'
  | 'live'
  | 'finished'
  | 'suspended'
  | 'postponed'
  | 'cancelled'
  | 'awarded';

export interface FixtureStatusView {
  /** Estado corto de API-Football (NS, FT, ABD…). */
  code: string;
  state: FixtureState;
  /** Para mostrar en español. */
  label: string;
}

const STATE_OF: Record<string, FixtureState> = {
  TBD: 'scheduled',
  NS: 'scheduled',
  FT: 'finished',
  AET: 'finished',
  PEN: 'finished',
  ABD: 'suspended',
  SUSP: 'suspended',
  PST: 'postponed',
  CANC: 'cancelled',
  AWD: 'awarded',
  WO: 'awarded',
  ...Object.fromEntries(LIVE_STATUSES.map((s) => [s, 'live' as const])),
};

const LABELS: Record<string, string> = {
  TBD: 'Por jugar (hora por definir)',
  NS: 'Por jugar',
  '1H': 'En juego · 1er tiempo',
  HT: 'En juego · Medio tiempo',
  '2H': 'En juego · 2º tiempo',
  ET: 'En juego · Tiempo extra',
  BT: 'En juego · Descanso del tiempo extra',
  P: 'En juego · Penales',
  INT: 'En juego · Interrumpido',
  LIVE: 'En juego',
  FT: 'Terminado',
  AET: 'Terminado (tiempo extra)',
  PEN: 'Terminado (penales)',
  ABD: 'Suspendido',
  SUSP: 'Suspendido',
  PST: 'Aplazado',
  CANC: 'Cancelado',
  AWD: 'Adjudicado por la mesa',
  WO: 'Adjudicado (no presentación)',
};

/** Estado para la interfaz. Un código desconocido se trata como por jugar. */
export function describeStatus(code: string): FixtureStatusView {
  return {
    code,
    state: STATE_OF[code] ?? 'scheduled',
    label: LABELS[code] ?? code,
  };
}
