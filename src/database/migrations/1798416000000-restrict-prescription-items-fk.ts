import type { MigrationInterface, QueryRunner } from 'typeorm';

export class RestrictPrescriptionItemsFk1798416000000 implements MigrationInterface {
  name = 'RestrictPrescriptionItemsFk1798416000000';

  // Deleting a prescription must fail while it still has items.
  async up(queryRunner: QueryRunner): Promise<void> {
    await this.replaceForeignKey(queryRunner, 'RESTRICT');
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await this.replaceForeignKey(queryRunner, 'CASCADE');
  }

  private async replaceForeignKey(
    queryRunner: QueryRunner,
    onDelete: 'RESTRICT' | 'CASCADE',
  ): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "prescription_items"
        DROP CONSTRAINT "FK_prescription_items_prescription_id",
        ADD CONSTRAINT "FK_prescription_items_prescription_id"
          FOREIGN KEY ("prescription_id") REFERENCES "prescriptions"("id")
          ON DELETE ${onDelete} ON UPDATE NO ACTION
    `);
  }
}
