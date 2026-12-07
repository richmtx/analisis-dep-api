import type {
  Comparison,
  Direction,
  LastOption,
  MeasureKey,
  TeamStats,
} from './compare-stats';

export interface TeamRefView {
  /** Id de API-Football (el que reciben teamA y teamB). */
  apiFootballId: number;
  /** teams.id */
  id: number;
  name: string;
  logo: string | null;
}

/** GET /api/compare/teams */
export interface CompareTeamsResponse {
  league: { id: number; name: string };
  season: { year: number; label: string };
  /** Grupo de la tabla del que sale rank (p. ej. "Liga MX: Apertura"); null sin tabla. */
  standingsGroup: string | null;
  standingsFetchedAt: string | null;
  /** Ordenados por nombre. */
  teams: (TeamRefView & { rank: number | null })[];
}

export interface FormEntryView {
  fixtureId: string;
  /** ISO 8601 en UTC. */
  date: string;
  competition: { id: number; name: string };
  opponent: TeamRefView;
  venue: 'home' | 'away';
  /** Goles del partido (incluye tiempo extra). */
  score: { home: number; away: number };
  penalties: { home: number; away: number } | null;
  result: 'G' | 'E' | 'P';
  /** Ganó, Empató o Perdió. */
  resultText: string;
}

export interface StandingView {
  group: string;
  fetchedAt: string;
  rank: number;
  points: number;
  played: number;
  win: number;
  draw: number;
  lose: number;
  goalsFor: number;
  goalsAgainst: number;
  goalsDiff: number;
  form: string | null;
  description: string | null;
}

export interface CompareTeamView {
  team: TeamRefView;
  /** null si el servicio de modelos no respondió (motivo en modelStatus). */
  model: {
    /** El equipo en /ratings; null si el modelo no lo trae. */
    rating: Record<string, unknown> | null;
    /** Puntos semanales de /ratings/history; null si no se pudo obtener. */
    history: Record<string, unknown>[] | null;
  } | null;
  stats: TeamStats;
  form: {
    /** Últimos 5 en la liga (cualquier temporada), del más reciente al más antiguo. */
    league: FormEntryView[];
    /** Últimos 5 en todas las competiciones; null si no se han descargado. */
    allCompetitions: FormEntryView[] | null;
    allCompetitionsReason: string | null;
  };
  standing: StandingView | null;
  standingReason: string | null;
}

/** GET /api/compare */
export interface CompareResponse {
  league: { id: number; name: string };
  season: { year: number; label: string };
  filters: { last: LastOption };
  generatedAt: string;
  teamA: CompareTeamView;
  teamB: CompareTeamView;
  /** Datos de la liga según el modelo (/ratings): ventaja de local, promedios, umbrales, definiciones. */
  modelLeague: {
    league: Record<string, unknown>;
    nTeams: number | null;
    /** Datos de /ratings/history (frecuencia y regla de los puntos); null si falló. */
    history: Record<string, unknown> | null;
    definitions: Record<string, unknown>;
  } | null;
  modelStatus: {
    available: boolean;
    /** Fecha de corte pedida (hoy en hora de México). */
    date: string;
    reason: string | null;
    historyReason: string | null;
  };
  headToHead: {
    /** Del más reciente al más antiguo, cualquier competición. */
    matches: {
      fixtureId: string;
      date: string;
      competition: { id: number; name: string };
      home: { id: number; name: string };
      away: { id: number; name: string };
      score: { home: number; away: number };
      penalties: { home: number; away: number } | null;
      /** teamA, teamB o null (empate, aunque se haya definido en penales). */
      winner: 'teamA' | 'teamB' | null;
    }[];
    summary: {
      matches: number;
      teamAWins: number;
      teamBWins: number;
      draws: number;
      goals: { teamA: number; teamB: number };
    };
    /** Última descarga del historial del par desde API-Football; null si nunca se descargó. */
    fetchedAt: string | null;
  };
  /** Medidas en el orden en que se muestran y qué dirección es mejor. */
  measures: { key: MeasureKey; label: string; direction: Direction }[];
  /** Qué equipo está mejor en cada medida (null en las neutrales o sin dato). */
  comparison: Comparison;
  definitions: Record<string, string>;
}
