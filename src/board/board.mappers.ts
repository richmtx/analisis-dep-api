import { Fixture } from '../football/entities/fixture.entity';
import { describeStatus } from '../football/fixture-status';
import { isLiveStatus } from '../sync/live-rules';
import { Team } from '../football/entities/team.entity';
import type { OddsSnapshot } from '../odds/entities/odds-snapshot.entity';
import {
  ModelOutcomes,
  ModelPrediction,
} from '../predictions/model-service.types';
import {
  Competitor,
  MarketSource,
  ModelIssue,
  OutcomeKey,
  OutcomeProbability,
  ScoreView,
  SportEvent,
} from './board.types';

const OUTCOMES: OutcomeKey[] = ['home', 'draw', 'away'];

/**
 * Abreviaturas fijas por nombre de API-Football. Los demás usan las 3 primeras
 * letras sin el prefijo del club; aquí van los que así chocarían o se leen mal.
 */
const SHORT_NAMES: Record<string, string> = {
  // Liga MX
  'Atletico San Luis': 'ASL',
  'CF Pachuca': 'PAC',
  'Club America': 'AME',
  'Club Queretaro': 'QRO',
  'Club Tijuana': 'TIJ',
  'Cruz Azul': 'CAZ',
  'FC Juarez': 'JUA',
  'Guadalajara Chivas': 'GDL',
  Monterrey: 'MTY',
  'Santos Laguna': 'SAN',
  'Tigres UANL': 'TIG',
  'U.N.A.M. - Pumas': 'PUM',
  // Europa
  'Manchester City': 'MCI',
  'Manchester United': 'MUN',
  'Bayer Leverkusen': 'LEV',
  'Paris Saint Germain': 'PSG',
};

/** Prefijos de club que no sirven para distinguir equipos (Real Madrid → MAD). */
const CLUB_PREFIX =
  /^(?:\d+\.?|Club|CF|FC|CD|AC|AS|SS|SSC|US|OGC|RC|SC|SV|TSG|VfB|VfL|RB|Real|Borussia|Olympique|Stade|Racing)\s+/i;

export function shortName(name: string): string {
  if (SHORT_NAMES[name]) return SHORT_NAMES[name];
  let rest = name
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .trim();
  // Se quitan prefijos mientras quede al menos una palabra con letras.
  for (let m = CLUB_PREFIX.exec(rest); m; m = CLUB_PREFIX.exec(rest)) {
    const next = rest.slice(m[0].length);
    if (!/[A-Za-z]/.test(next)) break;
    rest = next;
  }
  return rest
    .replace(/[^A-Za-z]/g, '')
    .slice(0, 3)
    .toUpperCase();
}

export function toCompetitor(team: Team): Competitor {
  return {
    id: String(team.id),
    name: team.name,
    shortName: shortName(team.name),
  };
}

/** Probabilidades de mercado sin margen y su origen. */
export interface MarketView {
  probabilities: ModelOutcomes;
  source: MarketSource;
}

/**
 * Mercado de un partido:
 * - Temporada actual: la última captura de The Odds API hecha antes del inicio
 *   (`snapshot` ya viene elegido con esa regla). No se usa el cierre.
 * - Temporadas pasadas: Pinnacle al cierre, del servicio de modelos.
 */
export function resolveMarket(
  isCurrentSeason: boolean,
  prediction: ModelPrediction | null,
  snapshot: OddsSnapshot | null,
): MarketView | null {
  if (isCurrentSeason) {
    if (!snapshot) return null;
    const count = snapshot.bookmakers.length;
    return {
      probabilities: {
        home: snapshot.homeProb,
        draw: snapshot.drawProb,
        away: snapshot.awayProb,
      },
      source: {
        kind: 'snapshot',
        bookmaker: snapshot.bookmaker,
        label:
          snapshot.bookmaker === 'average'
            ? `Promedio de ${count} ${count === 1 ? 'casa' : 'casas'}`
            : bookmakerLabel(snapshot.bookmaker),
        capturedAt: snapshot.capturedAt.toISOString(),
        bookmakersCount: count,
        margin: snapshot.margin,
      },
    };
  }
  const m = prediction?.market;
  if (!m) return null;
  return {
    probabilities: { home: m.home, draw: m.draw, away: m.away },
    source: {
      kind: 'closing',
      bookmaker: 'pinnacle',
      label: 'Pinnacle al cierre',
      capturedAt: null,
      bookmakersCount: 1,
      margin: m.margin,
    },
  };
}

function bookmakerLabel(key: string): string {
  return key === 'pinnacle' ? 'Pinnacle' : key;
}

/** Dixon-Coles como "model" y el mercado elegido por resolveMarket como "market". */
export function outcomeProbabilities(
  p: ModelPrediction | null,
  market: MarketView | null,
): OutcomeProbability[] {
  return OUTCOMES.map((outcome) => ({
    outcome,
    model: p ? p.dixon_coles[outcome] : null,
    market: market ? market.probabilities[outcome] : null,
  }));
}

const pair = (home: number | null, away: number | null) =>
  home !== null && away !== null ? { home, away } : null;

/** Marcador del partido; null si todavía no tiene goles registrados. */
export function scoreOf(f: Fixture): ScoreView | null {
  if (f.homeGoals === null || f.awayGoals === null) return null;
  return {
    home: f.homeGoals,
    away: f.awayGoals,
    halftime: pair(f.halftimeHome, f.halftimeAway),
    fulltime: pair(f.fulltimeHome, f.fulltimeAway),
    extratime: pair(f.extratimeHome, f.extratimeAway),
    penalties: pair(f.penaltyHome, f.penaltyAway),
  };
}

export function toSportEvent(
  f: Fixture,
  prediction: ModelPrediction | null,
  modelError: ModelIssue | null,
  market: MarketView | null,
  hasPreMatchPrediction: boolean | null = null,
): SportEvent {
  return {
    id: String(f.id),
    sport: 'futbol',
    startTime: f.kickoffAt.toISOString(),
    home: toCompetitor(f.homeTeam),
    away: toCompetitor(f.awayTeam),
    venue: f.venue?.name ?? null,
    // API-Football no da la superficie en /fixtures; por ahora siempre null.
    surface: null,
    probabilities: outcomeProbabilities(prediction, market),
    marketSource: market?.source ?? null,
    modelError,
    status: describeStatus(f.statusShort),
    score: scoreOf(f),
    minute:
      isLiveStatus(f.statusShort) && f.elapsed !== null
        ? { elapsed: f.elapsed, extra: f.elapsedExtra }
        : null,
    liveUpdatedAt: f.liveUpdatedAt ? f.liveUpdatedAt.toISOString() : null,
    hasPreMatchPrediction,
  };
}
