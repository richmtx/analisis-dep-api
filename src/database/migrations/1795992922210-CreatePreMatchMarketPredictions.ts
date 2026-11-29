import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreatePreMatchMarketPredictions1795992922210 implements MigrationInterface {
  name = 'CreatePreMatchMarketPredictions1795992922210';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE \`pre_match_market_predictions\` (\`id\` int UNSIGNED NOT NULL AUTO_INCREMENT, \`fixture_id\` int UNSIGNED NOT NULL, \`market\` varchar(40) NOT NULL, \`line\` varchar(10) NOT NULL DEFAULT '', \`side\` varchar(20) NOT NULL, \`probability\` double NOT NULL, \`expected\` double NULL, \`model_version\` varchar(100) NOT NULL, \`is_favorite\` tinyint NOT NULL, \`captured_at\` datetime(6) NOT NULL, \`kickoff_at\` datetime NOT NULL, \`counted\` tinyint NULL, \`actual\` varchar(20) NULL, \`hit\` tinyint NULL, \`log_loss\` double NULL, \`brier\` double NULL, \`graded_at\` datetime(6) NULL, \`created_at\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6), INDEX \`idx_pmmp_market\` (\`market\`, \`line\`), INDEX \`idx_pmmp_grading\` (\`counted\`, \`graded_at\`), UNIQUE INDEX \`uq_pmmp_capture\` (\`fixture_id\`, \`market\`, \`line\`, \`side\`, \`captured_at\`), PRIMARY KEY (\`id\`)) ENGINE=InnoDB`,
    );
    await queryRunner.query(
      `ALTER TABLE \`pre_match_market_predictions\` ADD CONSTRAINT \`FK_9276cc8402244dbdb9f5b2c505a\` FOREIGN KEY (\`fixture_id\`) REFERENCES \`fixtures\`(\`id\`) ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE \`pre_match_market_predictions\` DROP FOREIGN KEY \`FK_9276cc8402244dbdb9f5b2c505a\``,
    );
    await queryRunner.query(
      `DROP INDEX \`uq_pmmp_capture\` ON \`pre_match_market_predictions\``,
    );
    await queryRunner.query(
      `DROP INDEX \`idx_pmmp_grading\` ON \`pre_match_market_predictions\``,
    );
    await queryRunner.query(
      `DROP INDEX \`idx_pmmp_market\` ON \`pre_match_market_predictions\``,
    );
    await queryRunner.query(`DROP TABLE \`pre_match_market_predictions\``);
  }
}
