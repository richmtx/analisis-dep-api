import { Fixture } from '../football/entities/fixture.entity';
import { Team } from '../football/entities/team.entity';
import { ModelPrediction } from '../predictions/model-service.types';
import {
  Competitor,
  ModelIssue,
  OutcomeKey,
  OutcomeProbability,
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

/** Dixon-Coles como "model" y Pinnacle como "market"; null donde no hay dato. */
export function outcomeProbabilities(
  p: ModelPrediction | null,
): OutcomeProbability[] {
  return OUTCOMES.map((outcome) => ({
    outcome,
    model: p ? p.dixon_coles[outcome] : null,
    market: p?.market ? p.market[outcome] : null,
  }));
}

export function toSportEvent(
  f: Fixture,
  prediction: ModelPrediction | null,
  modelError: ModelIssue | null,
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
    probabilities: outcomeProbabilities(prediction),
    modelError,
  };
}
