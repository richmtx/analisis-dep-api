/**
 * Sport key de The Odds API por id de liga en API-Football. Confirmadas con
 * GET /v4/sports el 2026-11-27 (las seis activas).
 */
export const ODDS_SPORT_KEYS: Readonly<Record<number, string>> = {
  262: 'soccer_mexico_ligamx',
  39: 'soccer_epl',
  140: 'soccer_spain_la_liga',
  135: 'soccer_italy_serie_a',
  78: 'soccer_germany_bundesliga',
  61: 'soccer_france_ligue_one',
};

/**
 * Equivalencias de nombres: nombre en The Odds API → id del equipo en API-Football.
 *
 * Solo hacen falta para los nombres que no coinciden después de normalizar
 * (minúsculas, sin acentos ni signos): "Alavés" y "Alaves" ya coinciden solos.
 * Los nombres se tomaron de GET /v4/sports/{sport}/participants el 2026-11-27 y
 * cubren a todos los equipos de las temporadas 2025 y 2026.
 *
 * Si un equipo nuevo (p. ej. un ascendido) no empareja, aparece en
 * GET /api/sync/status → odds.unmatched y en el log; se agrega aquí.
 */
export const ODDS_TEAM_ALIASES: Readonly<
  Record<number, Readonly<Record<string, number>>>
> = {
  // Liga MX
  262: {
    América: 2287, // Club America
    Guadalajara: 2278, // Guadalajara Chivas
    'Mazatlán FC': 14002, // Mazatlán
    Pachuca: 2292, // CF Pachuca
    Pumas: 2286, // U.N.A.M. - Pumas
    Querétaro: 2290, // Club Queretaro
    Tigres: 2279, // Tigres UANL
    Tijuana: 2280, // Club Tijuana
  },
  // Premier League
  39: {
    'Brighton and Hove Albion': 51, // Brighton
    'Coventry City': 1346, // Coventry
    'Ipswich Town': 57, // Ipswich
    'Leeds United': 63, // Leeds
    'Newcastle United': 34, // Newcastle
    'Tottenham Hotspur': 47, // Tottenham
    'West Ham United': 48, // West Ham
    'Wolverhampton Wanderers': 39, // Wolves
  },
  // La Liga
  140: {
    'Athletic Bilbao': 531, // Athletic Club
    'CA Osasuna': 727, // Osasuna
    'Elche CF': 797, // Elche
    'Real Racing Club de Santander': 4665, // Racing Santander
  },
  // Serie A
  135: {
    'Atalanta BC': 499, // Atalanta
    'Inter Milan': 505, // Inter
  },
  // Bundesliga
  78: {
    Augsburg: 170, // FC Augsburg
    'Bayern Munich': 157, // Bayern München
    Elversberg: 1660, // SV Elversberg
    'SC Paderborn': 185, // SC Paderborn 07
    'TSG Hoffenheim': 167, // 1899 Hoffenheim
  },
  // Ligue 1
  61: {
    'AS Monaco': 91, // Monaco
    Brest: 106, // Stade Brestois 29
    'Le Mans FC': 1298, // Le Mans
    'RC Lens': 116, // Lens
    Troyes: 110, // Estac Troyes
  },
};
