import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreatePreMatchPredictionsTable1793675715343 implements MigrationInterface {
  name = 'CreatePreMatchPredictionsTable1793675715343';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE \`pre_match_predictions\` (\`id\` int UNSIGNED NOT NULL AUTO_INCREMENT, \`fixture_id\` int UNSIGNED NOT NULL, \`model_version\` varchar(100) NOT NULL, \`response\` json NOT NULL, \`computed_at\` datetime(6) NOT NULL, \`kickoff_at\` datetime NOT NULL, \`created_at\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6), UNIQUE INDEX \`uq_pre_match_predictions_fixture\` (\`fixture_id\`), PRIMARY KEY (\`id\`)) ENGINE=InnoDB`,
    );
    await queryRunner.query(
      `ALTER TABLE \`pre_match_predictions\` ADD CONSTRAINT \`FK_163785c4b8693c9fc6cf8837324\` FOREIGN KEY (\`fixture_id\`) REFERENCES \`fixtures\`(\`id\`) ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    // Las predicciones guardadas antes del inicio del partido ya son pronósticos
    // previos; se copia la más antigua de cada partido antes de que el backend
    // empiece a refrescarlas (y a sobrescribirlas) en la tabla predictions.
    await queryRunner.query(
      `INSERT IGNORE INTO \`pre_match_predictions\` (\`fixture_id\`, \`model_version\`, \`response\`, \`computed_at\`, \`kickoff_at\`)
       SELECT p.\`fixture_id\`, p.\`model_version\`, p.\`response\`, p.\`computed_at\`, f.\`kickoff_at\`
       FROM \`predictions\` p
       JOIN \`fixtures\` f ON f.\`id\` = p.\`fixture_id\`
       WHERE p.\`computed_at\` < f.\`kickoff_at\`
       ORDER BY p.\`computed_at\` ASC, p.\`id\` ASC`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE \`pre_match_predictions\` DROP FOREIGN KEY \`FK_163785c4b8693c9fc6cf8837324\``,
    );
    await queryRunner.query(
      `DROP INDEX \`uq_pre_match_predictions_fixture\` ON \`pre_match_predictions\``,
    );
    await queryRunner.query(`DROP TABLE \`pre_match_predictions\``);
  }
}
