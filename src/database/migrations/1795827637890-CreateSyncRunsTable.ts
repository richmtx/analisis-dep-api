import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateSyncRunsTable1795827637890 implements MigrationInterface {
  name = 'CreateSyncRunsTable1795827637890';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE \`sync_runs\` (\`id\` int UNSIGNED NOT NULL AUTO_INCREMENT, \`task\` varchar(20) NOT NULL, \`trigger_type\` varchar(20) NOT NULL, \`started_at\` datetime(3) NOT NULL, \`finished_at\` datetime(3) NULL, \`status\` varchar(20) NOT NULL, \`requests_spent\` int UNSIGNED NULL, \`fixtures_created\` int UNSIGNED NULL, \`fixtures_updated\` int UNSIGNED NULL, \`predictions_saved\` int UNSIGNED NULL, \`error\` text NULL, \`details\` json NULL, INDEX \`idx_sync_runs_task_started\` (\`task\`, \`started_at\`), PRIMARY KEY (\`id\`)) ENGINE=InnoDB`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX \`idx_sync_runs_task_started\` ON \`sync_runs\``,
    );
    await queryRunner.query(`DROP TABLE \`sync_runs\``);
  }
}
