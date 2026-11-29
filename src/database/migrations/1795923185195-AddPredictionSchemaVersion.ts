import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddPredictionSchemaVersion1795923185195 implements MigrationInterface {
  name = 'AddPredictionSchemaVersion1795923185195';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE \`predictions\` ADD \`response_schema_version\` smallint UNSIGNED NULL`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE \`predictions\` DROP COLUMN \`response_schema_version\``,
    );
  }
}
