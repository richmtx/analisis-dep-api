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

/**
 * Sport key de The Odds API de las copas europeas (EUROPEAN_CUPS). Confirmadas
 * con GET /v4/sports el 2026-12-12.
 */
export const ODDS_CUP_SPORT_KEYS: Readonly<Record<number, string>> = {
  2: 'soccer_uefa_champs_league',
  3: 'soccer_uefa_europa_league',
  848: 'soccer_uefa_europa_conference_league',
};

/** Ligas europeas del catálogo cuyas equivalencias valen también en las copas. */
const EUROPEAN_LEAGUE_IDS = [39, 140, 135, 78, 61] as const;

/**
 * Equivalencias de equipos de otras ligas que juegan las copas. The Odds API usa
 * el mismo nombre de un equipo en todas sus competiciones, así que los de las
 * cinco ligas ya se cubren con ODDS_TEAM_ALIASES.
 *
 * Cada una se verificó el 2026-12-12 con GET /v4/sports/{sport}/events: el
 * evento coincide en hora con un solo partido guardado y el rival ya estaba
 * identificado (o ambos nombres son inequívocos). Un equipo que no esté aquí ni
 * coincida por nombre se guarda sin partido y con aviso; no se adivina.
 */
export const ODDS_CUP_TEAM_ALIASES: Readonly<Record<string, number>> = {
  // Champions League
  'AEK Athens': 575, // AEK Athens FC
  'Bodø/Glimt': 327, // Bodo/Glimt
  'Club Brugge': 569, // Club Brugge KV
  LASK: 1026, // Lask Linz
  Porto: 212, // FC Porto
  'Sabah FK': 13976, // Sabah FA
  'Sporting Lisbon': 228, // Sporting CP
  'Viking FK': 759, // Viking
  'ŠK Slovan Bratislava': 656, // Slovan Bratislava
  // Europa League
  'Besiktas JK': 549, // Beşiktaş
  'FC Ararat-Armenia': 3683, // Ararat-Armenia
  'Ferencváros TC': 651, // Ferencvarosi TC
  "Hapoel Be'er Sheva": 563, // Hapoel Beer Sheva
  'Jagiellonia Białystok': 336, // Jagiellonia
  'NK Celje': 4360, // Celje
  'OFI Crete': 1124, // OFI
  'Omonoia FC': 3402, // Omonia Nicosia
  'PFC Levski Sofia': 646, // Levski Sofia
  Salzburg: 571, // Red Bull Salzburg
  'SK Sturm Graz': 637, // Sturm Graz
  'Sparta Prague': 628, // Sparta Praha
  'Union Saint-Gilloise': 1393, // Union St. Gilloise
  'Viktoria Plzeň': 567, // Plzen
  // Conference League
  'AGF Aarhus': 406, // Aarhus
  'FC Kairat': 664, // Kairat Almaty
  'FC Twente Enschede': 415, // Twente
  'FK Borac Banja Luka': 3364, // Borac Banja Luka
  'FK Kauno Žalgiris': 3872, // Kauno Žalgiris
  'Hajduk Split': 608, // HNK Hajduk Split
  Hearts: 254, // Heart Of Midlothian
  'KF Egnatia': 3327, // Egnatia Rrogozhinë
  'KuPS Kuopio': 1165, // KuPS
  'Pafos FC': 3403, // Pafos
  'Panathinaikos FC': 617, // Panathinaikos
  'PFC CSKA Sofia': 853, // CSKA Sofia
  'Red Star Belgrade': 598, // FK Crvena Zvezda
  'Riga FC': 10124, // Riga
  'Sint Truiden': 735, // St. Truiden
  'SK Brann': 319, // Brann
};

/**
 * Equivalencias para emparejar una competición: las de su liga o, en una copa
 * europea, las de las cinco ligas europeas más las de la copa.
 */
export function oddsAliasesFor(
  league: number,
): Readonly<Record<string, number>> {
  if (!(league in ODDS_CUP_SPORT_KEYS)) return ODDS_TEAM_ALIASES[league] ?? {};
  return Object.assign(
    {},
    ...EUROPEAN_LEAGUE_IDS.map((id) => ODDS_TEAM_ALIASES[id]),
    ODDS_CUP_TEAM_ALIASES,
  ) as Record<string, number>;
}
