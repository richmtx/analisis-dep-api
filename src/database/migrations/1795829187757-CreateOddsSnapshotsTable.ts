import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateOddsSnapshotsTable1795829187757 implements MigrationInterface {
  name = 'CreateOddsSnapshotsTable1795829187757';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE \`odds_snapshots\` (\`id\` int UNSIGNED NOT NULL AUTO_INCREMENT, \`fixture_id\` int UNSIGNED NOT NULL, \`odds_event_id\` varchar(64) NOT NULL, \`bookmaker\` varchar(40) NOT NULL, \`bookmakers\` json NOT NULL, \`home_odds\` double NOT NULL, \`draw_odds\` double NOT NULL, \`away_odds\` double NOT NULL, \`home_prob\` double NOT NULL, \`draw_prob\` double NOT NULL, \`away_prob\` double NOT NULL, \`margin\` double NOT NULL, \`captured_at\` datetime(3) NOT NULL, \`bookmaker_updated_at\` datetime NULL, \`sync_run_id\` int UNSIGNED NULL, \`created_at\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6), INDEX \`idx_odds_snapshots_fixture_captured\` (\`fixture_id\`, \`captured_at\`), PRIMARY KEY (\`id\`)) ENGINE=InnoDB`,
    );
    await queryRunner.query(
      `ALTER TABLE \`sync_runs\` ADD \`odds_snapshots_saved\` int UNSIGNED NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE \`pre_match_predictions\` ADD \`odds_snapshot_id\` int UNSIGNED NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE \`odds_snapshots\` ADD CONSTRAINT \`FK_cde82a473bbbc192d6e1be37d42\` FOREIGN KEY (\`fixture_id\`) REFERENCES \`fixtures\`(\`id\`) ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE \`pre_match_predictions\` ADD CONSTRAINT \`FK_0d487f4d9756cfd11fc45fb6803\` FOREIGN KEY (\`odds_snapshot_id\`) REFERENCES \`odds_snapshots\`(\`id\`) ON DELETE SET NULL ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE \`pre_match_predictions\` DROP FOREIGN KEY \`FK_0d487f4d9756cfd11fc45fb6803\``,
    );
    await queryRunner.query(
      `ALTER TABLE \`odds_snapshots\` DROP FOREIGN KEY \`FK_cde82a473bbbc192d6e1be37d42\``,
    );
    await queryRunner.query(
      `ALTER TABLE \`pre_match_predictions\` DROP COLUMN \`odds_snapshot_id\``,
    );
    await queryRunner.query(
      `ALTER TABLE \`sync_runs\` DROP COLUMN \`odds_snapshots_saved\``,
    );
    await queryRunner.query(
      `DROP INDEX \`idx_odds_snapshots_fixture_captured\` ON \`odds_snapshots\``,
    );
    await queryRunner.query(`DROP TABLE \`odds_snapshots\``);
  }
}
