import { MigrationInterface, QueryRunner } from 'typeorm';

export class SignedEventMinutes1795835803313 implements MigrationInterface {
  name = 'SignedEventMinutes1795835803313';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE \`fixture_events\` CHANGE \`elapsed\` \`elapsed\` smallint NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE \`fixture_events\` CHANGE \`extra\` \`extra\` smallint NULL`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE \`fixture_events\` CHANGE \`extra\` \`extra\` smallint UNSIGNED NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE \`fixture_events\` CHANGE \`elapsed\` \`elapsed\` smallint UNSIGNED NULL`,
    );
  }
}
