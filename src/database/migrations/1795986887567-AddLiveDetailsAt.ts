import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddLiveDetailsAt1795986887567 implements MigrationInterface {
  name = 'AddLiveDetailsAt1795986887567';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE \`fixtures\` ADD \`live_details_at\` datetime(3) NULL`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE \`fixtures\` DROP COLUMN \`live_details_at\``,
    );
  }
}
