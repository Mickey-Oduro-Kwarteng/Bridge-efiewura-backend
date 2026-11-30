import { MigrationInterface, QueryRunner } from "typeorm";

export class RemainingTickets1795800246195 implements MigrationInterface {
    name = 'RemainingTickets1795800246195'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "session" ADD "step_up_at" TIMESTAMP WITH TIME ZONE`);
        await queryRunner.query(`ALTER TABLE "vault_item" ADD "purged_at" TIMESTAMP WITH TIME ZONE`);
        await queryRunner.query(`ALTER TABLE "recovery_request" ADD "recipient_public_key" text`);
        await queryRunner.query(`ALTER TABLE "recovery_request" ADD "rewrapped_key" text`);
        await queryRunner.query(`ALTER TABLE "recovery_request" ADD "decided_by" uuid`);
        await queryRunner.query(`ALTER TABLE "recovery_request" ADD "decided_at" TIMESTAMP WITH TIME ZONE`);
        await queryRunner.query(`ALTER TABLE "recovery_request" ADD "decision_reason" character varying`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "recovery_request" DROP COLUMN "decision_reason"`);
        await queryRunner.query(`ALTER TABLE "recovery_request" DROP COLUMN "decided_at"`);
        await queryRunner.query(`ALTER TABLE "recovery_request" DROP COLUMN "decided_by"`);
        await queryRunner.query(`ALTER TABLE "recovery_request" DROP COLUMN "rewrapped_key"`);
        await queryRunner.query(`ALTER TABLE "recovery_request" DROP COLUMN "recipient_public_key"`);
        await queryRunner.query(`ALTER TABLE "vault_item" DROP COLUMN "purged_at"`);
        await queryRunner.query(`ALTER TABLE "session" DROP COLUMN "step_up_at"`);
    }

}
