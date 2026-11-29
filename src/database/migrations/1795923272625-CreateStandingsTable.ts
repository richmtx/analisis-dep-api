import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateStandingsTable1795923272625 implements MigrationInterface {
  name = 'CreateStandingsTable1795923272625';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE \`standings\` (\`id\` int UNSIGNED NOT NULL AUTO_INCREMENT, \`competition_id\` int UNSIGNED NOT NULL, \`season_id\` int UNSIGNED NOT NULL, \`fetched_at\` datetime(3) NOT NULL, \`groups\` json NOT NULL, \`raw_response_id\` int UNSIGNED NOT NULL, UNIQUE INDEX \`uq_standings_season\` (\`season_id\`), PRIMARY KEY (\`id\`)) ENGINE=InnoDB`,
    );
    await queryRunner.query(
      `ALTER TABLE \`standings\` ADD CONSTRAINT \`FK_fdf126e57b390513e45ae8851fc\` FOREIGN KEY (\`competition_id\`) REFERENCES \`competitions\`(\`id\`) ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE \`standings\` ADD CONSTRAINT \`FK_1cbf833fe0fcac851d9819bc861\` FOREIGN KEY (\`season_id\`) REFERENCES \`seasons\`(\`id\`) ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE \`standings\` DROP FOREIGN KEY \`FK_1cbf833fe0fcac851d9819bc861\``,
    );
    await queryRunner.query(
      `ALTER TABLE \`standings\` DROP FOREIGN KEY \`FK_fdf126e57b390513e45ae8851fc\``,
    );
    await queryRunner.query(
      `DROP INDEX \`uq_standings_season\` ON \`standings\``,
    );
    await queryRunner.query(`DROP TABLE \`standings\``);
  }
}
