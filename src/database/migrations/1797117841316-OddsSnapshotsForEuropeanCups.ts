import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Cuotas de las copas europeas: un evento cuyo equipo no se pudo emparejar se
 * guarda sin partido (fixture_id NULL) y con el aviso en link_warning. Se
 * guardan también la competición y los nombres de The Odds API para poder
 * ligarlo después. El índice por evento sirve para no repetir capturas iguales.
 */
export class OddsSnapshotsForEuropeanCups1797117841316 implements MigrationInterface {
  name = 'OddsSnapshotsForEuropeanCups1797117841316';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE \`odds_snapshots\` MODIFY \`fixture_id\` int unsigned NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE \`odds_snapshots\`
         ADD \`sport_key\` varchar(64) NULL AFTER \`odds_event_id\`,
         ADD \`odds_home_team\` varchar(100) NULL AFTER \`sport_key\`,
         ADD \`odds_away_team\` varchar(100) NULL AFTER \`odds_home_team\`,
         ADD \`commence_time\` datetime NULL AFTER \`odds_away_team\`,
         ADD \`link_warning\` varchar(255) NULL AFTER \`commence_time\``,
    );
    await queryRunner.query(
      `CREATE INDEX \`idx_odds_snapshots_event_captured\` ON \`odds_snapshots\` (\`odds_event_id\`, \`captured_at\`)`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX \`idx_odds_snapshots_event_captured\` ON \`odds_snapshots\``,
    );
    await queryRunner.query(
      `ALTER TABLE \`odds_snapshots\`
         DROP COLUMN \`link_warning\`,
         DROP COLUMN \`commence_time\`,
         DROP COLUMN \`odds_away_team\`,
         DROP COLUMN \`odds_home_team\`,
         DROP COLUMN \`sport_key\``,
    );
    // Las capturas sin partido no caben en la columna NOT NULL.
    await queryRunner.query(
      `DELETE FROM \`odds_snapshots\` WHERE \`fixture_id\` IS NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE \`odds_snapshots\` MODIFY \`fixture_id\` int unsigned NOT NULL`,
    );
  }
}
