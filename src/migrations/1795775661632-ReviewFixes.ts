import { MigrationInterface, QueryRunner } from "typeorm";

export class ReviewFixes1795775661632 implements MigrationInterface {
    name = 'ReviewFixes1795775661632'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TABLE "mail_send" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "recipient_hash" character varying NOT NULL, "kind" character varying NOT NULL, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_152c79df1764b55a2ca6f2f6f12" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "IDX_ca61ccf3c3c881a87b910783e4" ON "mail_send"  ("recipient_hash", "kind", "created_at") `);
        await queryRunner.query(`ALTER TABLE "user" ADD "recovery_failed_attempts" integer NOT NULL DEFAULT '0'`);
        await queryRunner.query(`ALTER TABLE "user" ADD "recovery_locked_until" TIMESTAMP WITH TIME ZONE`);
        await queryRunner.query(`CREATE INDEX "IDX_2223e981900a413ce4ce6386f9" ON "session"  ("expires_at") `);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX "public"."IDX_2223e981900a413ce4ce6386f9"`);
        await queryRunner.query(`ALTER TABLE "user" DROP COLUMN "recovery_locked_until"`);
        await queryRunner.query(`ALTER TABLE "user" DROP COLUMN "recovery_failed_attempts"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_ca61ccf3c3c881a87b910783e4"`);
        await queryRunner.query(`DROP TABLE "mail_send"`);
    }

}
