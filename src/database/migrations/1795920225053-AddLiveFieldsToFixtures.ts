import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddLiveFieldsToFixtures1795920225053 implements MigrationInterface {
  name = 'AddLiveFieldsToFixtures1795920225053';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE \`fixtures\` ADD \`elapsed\` smallint NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE \`fixtures\` ADD \`elapsed_extra\` smallint NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE \`fixtures\` ADD \`live_updated_at\` datetime(3) NULL`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE \`fixtures\` DROP COLUMN \`live_updated_at\``,
    );
    await queryRunner.query(
      `ALTER TABLE \`fixtures\` DROP COLUMN \`elapsed_extra\``,
    );
    await queryRunner.query(`ALTER TABLE \`fixtures\` DROP COLUMN \`elapsed\``);
  }
}
