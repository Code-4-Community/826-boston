import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Lets a task belong to another task (its parent), so a task can have
 * sub-tasks. Self-referencing and nullable: deleting a parent keeps its
 * sub-tasks and just clears their link (ON DELETE SET NULL).
 *
 * Note: PluralNamingStrategy ignores @JoinColumn `name`, so the physical
 * column is "parentTask" (matching "personInCharge" and "anthology").
 */
export class AddTaskParent1795050000000 implements MigrationInterface {
  name = 'AddTaskParent1795050000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "tasks" ADD "parentTask" integer`);
    await queryRunner.query(
      `ALTER TABLE "tasks" ADD CONSTRAINT "FK_5c55e51d660fcd7174f7c10900e" FOREIGN KEY ("parentTask") REFERENCES "tasks"("id") ON DELETE SET NULL ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "tasks" DROP CONSTRAINT "FK_5c55e51d660fcd7174f7c10900e"`,
    );
    await queryRunner.query(`ALTER TABLE "tasks" DROP COLUMN "parentTask"`);
  }
}
