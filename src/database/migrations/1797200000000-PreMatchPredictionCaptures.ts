import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Bitácora 1X2 con varias capturas por partido: se cambia el índice único de
 * fixture_id (una fila por partido) a (fixture_id, computed_at) (una fila por
 * captura). Sirve para leer la última captura de cada partido y para que dos
 * pedidos simultáneos no guarden la misma captura dos veces. No toca ninguna
 * fila. El nuevo índice se crea antes de quitar el viejo porque la llave
 * foránea de fixture_id necesita un índice que empiece por esa columna.
 */
export class PreMatchPredictionCaptures1797200000000 implements MigrationInterface {
  name = 'PreMatchPredictionCaptures1797200000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE UNIQUE INDEX \`uq_pre_match_predictions_capture\` ON \`pre_match_predictions\` (\`fixture_id\`, \`computed_at\`)`,
    );
    await queryRunner.query(
      `DROP INDEX \`uq_pre_match_predictions_fixture\` ON \`pre_match_predictions\``,
    );
  }

  /**
   * Solo se puede revertir si ningún partido tiene más de una captura: las
   * capturas no se borran para volver al esquema anterior.
   */
  public async down(queryRunner: QueryRunner): Promise<void> {
    const rows = (await queryRunner.query(
      `SELECT COUNT(*) AS n FROM (
         SELECT fixture_id FROM \`pre_match_predictions\`
         GROUP BY fixture_id HAVING COUNT(*) > 1) d`,
    )) as { n: number | string }[];
    const n = Number(rows[0]?.n ?? 0);
    if (n > 0) {
      throw new Error(
        `No se puede revertir: ${n} partidos tienen más de una captura en pre_match_predictions y no se borran capturas.`,
      );
    }
    await queryRunner.query(
      `CREATE UNIQUE INDEX \`uq_pre_match_predictions_fixture\` ON \`pre_match_predictions\` (\`fixture_id\`)`,
    );
    await queryRunner.query(
      `DROP INDEX \`uq_pre_match_predictions_capture\` ON \`pre_match_predictions\``,
    );
  }
}
