import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddMatchDetailsAndOtherCompetitions1795835427753 implements MigrationInterface {
  name = 'AddMatchDetailsAndOtherCompetitions1795835427753';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE \`fixture_team_stats\` (\`id\` int UNSIGNED NOT NULL AUTO_INCREMENT, \`fixture_id\` int UNSIGNED NOT NULL, \`team_id\` int UNSIGNED NOT NULL, \`is_home\` tinyint NOT NULL, \`shots_total\` smallint UNSIGNED NULL, \`shots_on_goal\` smallint UNSIGNED NULL, \`shots_off_goal\` smallint UNSIGNED NULL, \`shots_blocked\` smallint UNSIGNED NULL, \`shots_inside_box\` smallint UNSIGNED NULL, \`shots_outside_box\` smallint UNSIGNED NULL, \`possession\` decimal(6,2) NULL, \`corners\` smallint UNSIGNED NULL, \`fouls\` smallint UNSIGNED NULL, \`offsides\` smallint UNSIGNED NULL, \`yellow_cards\` smallint UNSIGNED NULL, \`red_cards\` smallint UNSIGNED NULL, \`saves\` smallint UNSIGNED NULL, \`passes_total\` smallint UNSIGNED NULL, \`passes_accurate\` smallint UNSIGNED NULL, \`passes_pct\` decimal(6,2) NULL, \`expected_goals\` decimal(6,2) NULL, \`goals_prevented\` decimal(6,2) NULL, UNIQUE INDEX \`uq_fixture_team_stats\` (\`fixture_id\`, \`team_id\`), PRIMARY KEY (\`id\`)) ENGINE=InnoDB`,
    );
    await queryRunner.query(
      `CREATE TABLE \`fixture_lineups\` (\`id\` int UNSIGNED NOT NULL AUTO_INCREMENT, \`fixture_id\` int UNSIGNED NOT NULL, \`team_id\` int UNSIGNED NOT NULL, \`formation\` varchar(20) NULL, \`coach_api_id\` int UNSIGNED NULL, \`coach_name\` varchar(120) NULL, UNIQUE INDEX \`uq_fixture_lineups\` (\`fixture_id\`, \`team_id\`), PRIMARY KEY (\`id\`)) ENGINE=InnoDB`,
    );
    await queryRunner.query(
      `CREATE TABLE \`fixture_lineup_players\` (\`id\` int UNSIGNED NOT NULL AUTO_INCREMENT, \`lineup_id\` int UNSIGNED NOT NULL, \`player_api_id\` int UNSIGNED NULL, \`player_name\` varchar(120) NULL, \`number\` smallint UNSIGNED NULL, \`position\` varchar(5) NULL, \`grid\` varchar(10) NULL, \`is_starter\` tinyint NOT NULL, \`sort_order\` smallint UNSIGNED NOT NULL, PRIMARY KEY (\`id\`)) ENGINE=InnoDB`,
    );
    await queryRunner.query(
      `CREATE TABLE \`fixture_events\` (\`id\` int UNSIGNED NOT NULL AUTO_INCREMENT, \`fixture_id\` int UNSIGNED NOT NULL, \`sort_order\` smallint UNSIGNED NOT NULL, \`team_id\` int UNSIGNED NULL, \`elapsed\` smallint UNSIGNED NULL, \`extra\` smallint UNSIGNED NULL, \`type\` varchar(20) NOT NULL, \`detail\` varchar(80) NULL, \`player_api_id\` int UNSIGNED NULL, \`player_name\` varchar(120) NULL, \`assist_api_id\` int UNSIGNED NULL, \`assist_name\` varchar(120) NULL, \`sub_out_api_id\` int UNSIGNED NULL, \`sub_out_name\` varchar(120) NULL, \`sub_in_api_id\` int UNSIGNED NULL, \`sub_in_name\` varchar(120) NULL, \`comments\` varchar(255) NULL, INDEX \`idx_fixture_events_fixture\` (\`fixture_id\`, \`sort_order\`), PRIMARY KEY (\`id\`)) ENGINE=InnoDB`,
    );
    await queryRunner.query(
      `CREATE TABLE \`team_season_fetches\` (\`id\` int UNSIGNED NOT NULL AUTO_INCREMENT, \`team_id\` int UNSIGNED NOT NULL, \`season\` smallint UNSIGNED NOT NULL, \`fetched_at\` datetime(3) NOT NULL, \`fixtures\` smallint UNSIGNED NOT NULL, UNIQUE INDEX \`uq_team_season_fetches\` (\`team_id\`, \`season\`), PRIMARY KEY (\`id\`)) ENGINE=InnoDB`,
    );
    await queryRunner.query(
      `CREATE TABLE \`head_to_head_fetches\` (\`id\` int UNSIGNED NOT NULL AUTO_INCREMENT, \`team_a_id\` int UNSIGNED NOT NULL, \`team_b_id\` int UNSIGNED NOT NULL, \`fetched_at\` datetime(3) NOT NULL, \`fixtures\` smallint UNSIGNED NOT NULL, UNIQUE INDEX \`uq_head_to_head_fetches\` (\`team_a_id\`, \`team_b_id\`), PRIMARY KEY (\`id\`)) ENGINE=InnoDB`,
    );
    await queryRunner.query(
      `ALTER TABLE \`competitions\` ADD \`is_catalog\` tinyint NOT NULL DEFAULT 0`,
    );
    // Las seis ligas del catálogo (leagues.catalog.ts); las demás competiciones,
    // que llegan con los partidos de cada equipo, quedan fuera.
    await queryRunner.query(
      `UPDATE \`competitions\` SET \`is_catalog\` = 1 WHERE \`api_football_id\` IN (262, 39, 140, 135, 78, 61)`,
    );
    await queryRunner.query(
      `ALTER TABLE \`fixtures\` ADD \`details_fetched_at\` datetime NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE \`fixture_team_stats\` ADD CONSTRAINT \`FK_7d7751bbc8aa6975f0737cafaf0\` FOREIGN KEY (\`fixture_id\`) REFERENCES \`fixtures\`(\`id\`) ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE \`fixture_team_stats\` ADD CONSTRAINT \`FK_293d04840d1bb4f052d6e0bdc4a\` FOREIGN KEY (\`team_id\`) REFERENCES \`teams\`(\`id\`) ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE \`fixture_lineups\` ADD CONSTRAINT \`FK_111ca7c2b793156db1f76e2d96e\` FOREIGN KEY (\`fixture_id\`) REFERENCES \`fixtures\`(\`id\`) ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE \`fixture_lineups\` ADD CONSTRAINT \`FK_fc5bbdabacade4da19fdb8fe976\` FOREIGN KEY (\`team_id\`) REFERENCES \`teams\`(\`id\`) ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE \`fixture_lineup_players\` ADD CONSTRAINT \`FK_765d96b51fd2410a93507e34c53\` FOREIGN KEY (\`lineup_id\`) REFERENCES \`fixture_lineups\`(\`id\`) ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE \`fixture_events\` ADD CONSTRAINT \`FK_28d7307c37317d6573472dde6f5\` FOREIGN KEY (\`fixture_id\`) REFERENCES \`fixtures\`(\`id\`) ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE \`fixture_events\` ADD CONSTRAINT \`FK_8b8b3b7a1f59395ead62fb32856\` FOREIGN KEY (\`team_id\`) REFERENCES \`teams\`(\`id\`) ON DELETE SET NULL ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE \`team_season_fetches\` ADD CONSTRAINT \`FK_aab255e96c121727710af2b9c73\` FOREIGN KEY (\`team_id\`) REFERENCES \`teams\`(\`id\`) ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE \`head_to_head_fetches\` ADD CONSTRAINT \`FK_d98f3b29f8a2f3f1a86935e568b\` FOREIGN KEY (\`team_a_id\`) REFERENCES \`teams\`(\`id\`) ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE \`head_to_head_fetches\` ADD CONSTRAINT \`FK_663ef5fe3a89d99c3b89e8ca938\` FOREIGN KEY (\`team_b_id\`) REFERENCES \`teams\`(\`id\`) ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE \`head_to_head_fetches\` DROP FOREIGN KEY \`FK_663ef5fe3a89d99c3b89e8ca938\``,
    );
    await queryRunner.query(
      `ALTER TABLE \`head_to_head_fetches\` DROP FOREIGN KEY \`FK_d98f3b29f8a2f3f1a86935e568b\``,
    );
    await queryRunner.query(
      `ALTER TABLE \`team_season_fetches\` DROP FOREIGN KEY \`FK_aab255e96c121727710af2b9c73\``,
    );
    await queryRunner.query(
      `ALTER TABLE \`fixture_events\` DROP FOREIGN KEY \`FK_8b8b3b7a1f59395ead62fb32856\``,
    );
    await queryRunner.query(
      `ALTER TABLE \`fixture_events\` DROP FOREIGN KEY \`FK_28d7307c37317d6573472dde6f5\``,
    );
    await queryRunner.query(
      `ALTER TABLE \`fixture_lineup_players\` DROP FOREIGN KEY \`FK_765d96b51fd2410a93507e34c53\``,
    );
    await queryRunner.query(
      `ALTER TABLE \`fixture_lineups\` DROP FOREIGN KEY \`FK_fc5bbdabacade4da19fdb8fe976\``,
    );
    await queryRunner.query(
      `ALTER TABLE \`fixture_lineups\` DROP FOREIGN KEY \`FK_111ca7c2b793156db1f76e2d96e\``,
    );
    await queryRunner.query(
      `ALTER TABLE \`fixture_team_stats\` DROP FOREIGN KEY \`FK_293d04840d1bb4f052d6e0bdc4a\``,
    );
    await queryRunner.query(
      `ALTER TABLE \`fixture_team_stats\` DROP FOREIGN KEY \`FK_7d7751bbc8aa6975f0737cafaf0\``,
    );
    await queryRunner.query(
      `ALTER TABLE \`fixtures\` DROP COLUMN \`details_fetched_at\``,
    );
    await queryRunner.query(
      `ALTER TABLE \`competitions\` DROP COLUMN \`is_catalog\``,
    );
    await queryRunner.query(
      `DROP INDEX \`uq_head_to_head_fetches\` ON \`head_to_head_fetches\``,
    );
    await queryRunner.query(`DROP TABLE \`head_to_head_fetches\``);
    await queryRunner.query(
      `DROP INDEX \`uq_team_season_fetches\` ON \`team_season_fetches\``,
    );
    await queryRunner.query(`DROP TABLE \`team_season_fetches\``);
    await queryRunner.query(
      `DROP INDEX \`idx_fixture_events_fixture\` ON \`fixture_events\``,
    );
    await queryRunner.query(`DROP TABLE \`fixture_events\``);
    await queryRunner.query(`DROP TABLE \`fixture_lineup_players\``);
    await queryRunner.query(
      `DROP INDEX \`uq_fixture_lineups\` ON \`fixture_lineups\``,
    );
    await queryRunner.query(`DROP TABLE \`fixture_lineups\``);
    await queryRunner.query(
      `DROP INDEX \`uq_fixture_team_stats\` ON \`fixture_team_stats\``,
    );
    await queryRunner.query(`DROP TABLE \`fixture_team_stats\``);
  }
}
