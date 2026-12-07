/** Qué significa cada parte de GET /api/compare. Las del modelo vienen en modelLeague.definitions. */
export const COMPARE_DEFINITIONS: Record<string, string> = {
  stats:
    'Promedios por partido en la liga y la temporada actual, con los partidos terminados (incluye liguilla o playoffs de la liga, por eso pueden ser más que los jugados en la tabla) y las estadísticas guardadas (fixture_team_stats). Cada medida promedia solo los partidos que tienen ese dato; su campo matches dice cuántos fueron.',
  last: 'last=5 o 10: total usa los últimos 5 o 10 partidos del equipo; home y away, sus últimos 5 o 10 como local y como visitante. last=season (por defecto): todos los de la temporada.',
  withoutStats:
    'Partidos usados sin estadísticas guardadas: cuentan en goles a favor y en contra, pero no en las demás medidas.',
  goals:
    'Goles del partido tal como terminó (incluye tiempo extra; la tanda de penales no cuenta).',
  xg: 'xG (goles esperados) según API-Football, cuando lo trae. En contra es el xG del rival en ese partido.',
  cards:
    'Tarjetas = amarillas + rojas, igual que el modelo y la bitácora de mercados. Si falta una de las dos, el partido no cuenta en esa medida.',
  possession: 'Porcentaje de posesión (0 a 100).',
  leagueAverage:
    'Promedio por equipo y partido de toda la liga en la misma temporada (sin el filtro last): en total, todos los equipos; en home, los locales; en away, los visitantes.',
  comparison:
    'teamA o teamB es el que está mejor en esa medida: mayor es mejor en goles a favor, xG a favor, tiros, tiros a puerta y córners; menor es mejor en goles y xG en contra. equal si son iguales. Tarjetas, faltas y posesión son neutrales (null), igual que cuando falta el dato de alguno.',
  form: 'Resultado según los goles del partido: un partido definido en penales cuenta como empate. league son los últimos 5 en la liga (pueden ser de la temporada anterior); allCompetitions, los últimos 5 en cualquier competición, solo si ya se descargaron todos los partidos del equipo de esta temporada.',
  standing:
    'De la tabla de posiciones guardada de la temporada actual (la sincronización la descarga como máximo cada 3 h). En Liga MX, la del torneo del último partido jugado.',
  headToHead:
    'Últimos 10 enfrentamientos guardados entre los dos, en cualquier competición; los mismos que muestra el análisis del partido. No se piden a API-Football: los descarga la tarea de enriquecimiento (fetchedAt), así que de un par que nunca se ha descargado solo aparecen los partidos ya guardados.',
  model:
    'Datos de /ratings y /ratings/history del servicio de modelos con los partidos jugados antes de hoy (hora de México). Se guardan en caché por liga y día. Si el servicio no responde, model es null y modelStatus.reason dice por qué; el resto de la respuesta no cambia.',
};
