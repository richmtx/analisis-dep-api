import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateFootballTables1792985423687 implements MigrationInterface {
  name = 'CreateFootballTables1792985423687';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE \`teams\` (\`id\` int UNSIGNED NOT NULL AUTO_INCREMENT, \`api_football_id\` int UNSIGNED NOT NULL, \`name\` varchar(100) NOT NULL, \`logo\` varchar(255) NULL, \`created_at\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6), \`updated_at\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6), UNIQUE INDEX \`IDX_655b04e4e6558b510b89262b84\` (\`api_football_id\`), PRIMARY KEY (\`id\`)) ENGINE=InnoDB`,
    );
    await queryRunner.query(
      `CREATE TABLE \`venues\` (\`id\` int UNSIGNED NOT NULL AUTO_INCREMENT, \`api_football_id\` int UNSIGNED NULL, \`name\` varchar(150) NOT NULL, \`city\` varchar(100) NULL, \`surface\` varchar(50) NULL, \`created_at\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6), \`updated_at\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6), INDEX \`idx_venues_name_city\` (\`name\`, \`city\`), UNIQUE INDEX \`IDX_9f535b3bf4128a4d9fe34d8e6d\` (\`api_football_id\`), PRIMARY KEY (\`id\`)) ENGINE=InnoDB`,
    );
    await queryRunner.query(
      `CREATE TABLE \`seasons\` (\`id\` int UNSIGNED NOT NULL AUTO_INCREMENT, \`competition_id\` int UNSIGNED NOT NULL, \`year\` smallint UNSIGNED NOT NULL, \`start_date\` date NOT NULL, \`end_date\` date NOT NULL, \`is_current\` tinyint NOT NULL DEFAULT 0, \`created_at\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6), \`updated_at\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6), UNIQUE INDEX \`uq_seasons_competition_year\` (\`competition_id\`, \`year\`), PRIMARY KEY (\`id\`)) ENGINE=InnoDB`,
    );
    await queryRunner.query(
      `CREATE TABLE \`competitions\` (\`id\` int UNSIGNED NOT NULL AUTO_INCREMENT, \`api_football_id\` int UNSIGNED NOT NULL, \`name\` varchar(100) NOT NULL, \`country\` varchar(100) NOT NULL, \`type\` varchar(20) NOT NULL, \`logo\` varchar(255) NULL, \`created_at\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6), \`updated_at\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6), UNIQUE INDEX \`IDX_4be9956f03f165e15a36fa4197\` (\`api_football_id\`), PRIMARY KEY (\`id\`)) ENGINE=InnoDB`,
    );
    await queryRunner.query(
      `CREATE TABLE \`fixtures\` (\`id\` int UNSIGNED NOT NULL AUTO_INCREMENT, \`api_football_id\` int UNSIGNED NOT NULL, \`competition_id\` int UNSIGNED NOT NULL, \`season_id\` int UNSIGNED NOT NULL, \`round\` varchar(100) NOT NULL, \`kickoff_at\` datetime NOT NULL, \`status_short\` varchar(10) NOT NULL, \`home_team_id\` int UNSIGNED NOT NULL, \`away_team_id\` int UNSIGNED NOT NULL, \`venue_id\` int UNSIGNED NULL, \`referee\` varchar(100) NULL, \`home_goals\` tinyint UNSIGNED NULL, \`away_goals\` tinyint UNSIGNED NULL, \`halftime_home\` tinyint UNSIGNED NULL, \`halftime_away\` tinyint UNSIGNED NULL, \`fulltime_home\` tinyint UNSIGNED NULL, \`fulltime_away\` tinyint UNSIGNED NULL, \`extratime_home\` tinyint UNSIGNED NULL, \`extratime_away\` tinyint UNSIGNED NULL, \`penalty_home\` tinyint UNSIGNED NULL, \`penalty_away\` tinyint UNSIGNED NULL, \`created_at\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6), \`updated_at\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6), INDEX \`idx_fixtures_season_kickoff\` (\`season_id\`, \`kickoff_at\`), UNIQUE INDEX \`IDX_167d7bdcf31703dfa61bb57a95\` (\`api_football_id\`), PRIMARY KEY (\`id\`)) ENGINE=InnoDB`,
    );
    await queryRunner.query(
      `CREATE TABLE \`api_raw_responses\` (\`id\` int UNSIGNED NOT NULL AUTO_INCREMENT, \`endpoint\` varchar(100) NOT NULL, \`params\` json NOT NULL, \`params_key\` varchar(255) NOT NULL, \`http_status\` smallint UNSIGNED NOT NULL, \`has_errors\` tinyint NOT NULL DEFAULT 0, \`response\` json NOT NULL, \`fetched_at\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6), INDEX \`idx_api_raw_responses_lookup\` (\`endpoint\`, \`params_key\`, \`fetched_at\`), PRIMARY KEY (\`id\`)) ENGINE=InnoDB`,
    );
    await queryRunner.query(
      `ALTER TABLE \`seasons\` ADD CONSTRAINT \`FK_47b4c52ec141bc0ef8b7106777e\` FOREIGN KEY (\`competition_id\`) REFERENCES \`competitions\`(\`id\`) ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE \`fixtures\` ADD CONSTRAINT \`FK_7b56801adac5b5899339c383f19\` FOREIGN KEY (\`competition_id\`) REFERENCES \`competitions\`(\`id\`) ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE \`fixtures\` ADD CONSTRAINT \`FK_28501fa0fa262bcf1d31ca22d6a\` FOREIGN KEY (\`season_id\`) REFERENCES \`seasons\`(\`id\`) ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE \`fixtures\` ADD CONSTRAINT \`FK_67178c81d6df427c32d5cb9be1a\` FOREIGN KEY (\`home_team_id\`) REFERENCES \`teams\`(\`id\`) ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE \`fixtures\` ADD CONSTRAINT \`FK_11f1afdc843168c6b3e5865700c\` FOREIGN KEY (\`away_team_id\`) REFERENCES \`teams\`(\`id\`) ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE \`fixtures\` ADD CONSTRAINT \`FK_0037796e0e51094a91ecacacabc\` FOREIGN KEY (\`venue_id\`) REFERENCES \`venues\`(\`id\`) ON DELETE SET NULL ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE \`fixtures\` DROP FOREIGN KEY \`FK_0037796e0e51094a91ecacacabc\``,
    );
    await queryRunner.query(
      `ALTER TABLE \`fixtures\` DROP FOREIGN KEY \`FK_11f1afdc843168c6b3e5865700c\``,
    );
    await queryRunner.query(
      `ALTER TABLE \`fixtures\` DROP FOREIGN KEY \`FK_67178c81d6df427c32d5cb9be1a\``,
    );
    await queryRunner.query(
      `ALTER TABLE \`fixtures\` DROP FOREIGN KEY \`FK_28501fa0fa262bcf1d31ca22d6a\``,
    );
    await queryRunner.query(
      `ALTER TABLE \`fixtures\` DROP FOREIGN KEY \`FK_7b56801adac5b5899339c383f19\``,
    );
    await queryRunner.query(
      `ALTER TABLE \`seasons\` DROP FOREIGN KEY \`FK_47b4c52ec141bc0ef8b7106777e\``,
    );
    await queryRunner.query(
      `DROP INDEX \`idx_api_raw_responses_lookup\` ON \`api_raw_responses\``,
    );
    await queryRunner.query(`DROP TABLE \`api_raw_responses\``);
    await queryRunner.query(
      `DROP INDEX \`IDX_167d7bdcf31703dfa61bb57a95\` ON \`fixtures\``,
    );
    await queryRunner.query(
      `DROP INDEX \`idx_fixtures_season_kickoff\` ON \`fixtures\``,
    );
    await queryRunner.query(`DROP TABLE \`fixtures\``);
    await queryRunner.query(
      `DROP INDEX \`IDX_4be9956f03f165e15a36fa4197\` ON \`competitions\``,
    );
    await queryRunner.query(`DROP TABLE \`competitions\``);
    await queryRunner.query(
      `DROP INDEX \`uq_seasons_competition_year\` ON \`seasons\``,
    );
    await queryRunner.query(`DROP TABLE \`seasons\``);
    await queryRunner.query(
      `DROP INDEX \`IDX_9f535b3bf4128a4d9fe34d8e6d\` ON \`venues\``,
    );
    await queryRunner.query(
      `DROP INDEX \`idx_venues_name_city\` ON \`venues\``,
    );
    await queryRunner.query(`DROP TABLE \`venues\``);
    await queryRunner.query(
      `DROP INDEX \`IDX_655b04e4e6558b510b89262b84\` ON \`teams\``,
    );
    await queryRunner.query(`DROP TABLE \`teams\``);
  }
}
