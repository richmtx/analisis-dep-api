import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreatePredictionsTable1793153348341 implements MigrationInterface {
  name = 'CreatePredictionsTable1793153348341';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE \`predictions\` (\`id\` int UNSIGNED NOT NULL AUTO_INCREMENT, \`fixture_id\` int UNSIGNED NOT NULL, \`model_version\` varchar(100) NOT NULL, \`response\` json NOT NULL, \`computed_at\` datetime(6) NOT NULL, UNIQUE INDEX \`uq_predictions_fixture_model\` (\`fixture_id\`, \`model_version\`), PRIMARY KEY (\`id\`)) ENGINE=InnoDB`,
    );
    await queryRunner.query(
      `ALTER TABLE \`predictions\` ADD CONSTRAINT \`FK_836e8016048188075ecf390c7dc\` FOREIGN KEY (\`fixture_id\`) REFERENCES \`fixtures\`(\`id\`) ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE \`predictions\` DROP FOREIGN KEY \`FK_836e8016048188075ecf390c7dc\``,
    );
    await queryRunner.query(
      `DROP INDEX \`uq_predictions_fixture_model\` ON \`predictions\``,
    );
    await queryRunner.query(`DROP TABLE \`predictions\``);
  }
}
