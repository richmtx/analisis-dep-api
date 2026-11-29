/**
 * Borra los partidos ya guardados de las competiciones excluidas
 * (src/ingestion/excluded-competitions.ts). Usa el DataSource de las
 * migraciones: no arranca la app ni las tareas programadas, y no gasta
 * solicitudes de ninguna API.
 *
 *   npm run purge:excluded
 *
 * La descarga de datos extra hace lo mismo al empezar cada corrida.
 */
import dataSource from '../database/data-source';
import {
  EXCLUDED_COMPETITIONS,
  purgeExcludedCompetitions,
} from '../ingestion/excluded-competitions';

async function main() {
  await dataSource.initialize();
  try {
    console.log(
      `Excluidas: ${EXCLUDED_COMPETITIONS.map((c) => `${c.name} (${c.apiFootballId})`).join(', ')} y amistosos`,
    );
    const r = await purgeExcludedCompetitions(dataSource.manager);
    console.log(
      r.competitions.length
        ? `Borradas ${r.competitions.length} competiciones (${r.competitions.map((c) => c.name).join(', ')}): ${r.fixtures} partidos, ${r.seasons} temporadas y ${r.teams} equipos sin otros partidos.`
        : 'No había nada guardado de competiciones excluidas.',
    );
  } finally {
    await dataSource.destroy();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
