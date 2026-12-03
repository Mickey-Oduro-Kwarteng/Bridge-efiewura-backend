import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Emailed one-time codes replace Face ID (passkeys).
 * - adds otp_code
 * - drops passkey (with each device's backup copy of the vault key) and challenge
 * - ends every session that was not fully signed in (old "enrol" sessions waiting for Face ID)
 * - finishes sign-ups that only lacked Face ID: they had confirmed their email and set a password
 *
 * Vaults are unaffected: each one still opens with the master password, and the company copy
 * stays for full recovery. Going down recreates empty passkey tables; devices must be added again.
 */
export class EmailCodes1796282160787 implements MigrationInterface {
  name = 'EmailCodes1796282160787';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE TABLE "otp_code" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "user_id" uuid NOT NULL, "session_id" uuid NOT NULL, "purpose" character varying NOT NULL, "code_hash" character varying NOT NULL, "attempts" integer NOT NULL DEFAULT '0', "expires_at" TIMESTAMP WITH TIME ZONE NOT NULL, "used_at" TIMESTAMP WITH TIME ZONE, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_c2c773c7da0f03da4a23c4066a7" PRIMARY KEY ("id"))`);
    await queryRunner.query(`CREATE INDEX "IDX_bfeac2f6346d0812ce589e2753" ON "otp_code"  ("session_id", "purpose") `);
    await queryRunner.query(`ALTER TABLE "otp_code" ADD CONSTRAINT "FK_602ee2b662a48b9c9955e801d0d" FOREIGN KEY ("session_id") REFERENCES "session"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);

    await queryRunner.query(`DELETE FROM "session" WHERE "stage" <> 'full'`);
    await queryRunner.query(`UPDATE "user" SET "enrolled" = true WHERE "enrolled" = false`);
    await queryRunner.query(`DELETE FROM "email_token" WHERE "purpose" = 'device_recovery'`);
    await queryRunner.query(`UPDATE "recovery_request" SET "status" = 'expired', "token_hash" = NULL WHERE "type" IN ('passkey', 'device') AND "status" = 'started'`);

    await queryRunner.query(`ALTER TABLE "passkey" DROP CONSTRAINT "FK_2cdd8c9fe25bcdab1c4ea3057be"`);
    await queryRunner.query(`DROP TABLE "passkey"`);
    await queryRunner.query(`DROP TABLE "challenge"`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE TABLE "challenge" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "challenge" character varying NOT NULL, "user_id" uuid, "session_id" uuid, "purpose" character varying NOT NULL, "expires_at" TIMESTAMP WITH TIME ZONE NOT NULL, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "UQ_fc2b38e5c5af185baf081c023d3" UNIQUE ("challenge"), CONSTRAINT "PK_5f31455ad09ea6a836a06871b7a" PRIMARY KEY ("id"))`);
    await queryRunner.query(`CREATE TABLE "passkey" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "user_id" uuid NOT NULL, "credential_id" character varying NOT NULL, "public_key" bytea NOT NULL, "sign_count" bigint NOT NULL DEFAULT '0', "transports" text array NOT NULL DEFAULT '{}', "device_name" character varying NOT NULL, "wrapped_key_passkey" character varying NOT NULL, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "last_used_at" TIMESTAMP WITH TIME ZONE, CONSTRAINT "UQ_192d857208b2315375852a6e373" UNIQUE ("credential_id"), CONSTRAINT "PK_783e2060d8025abd6a6ca45d2c7" PRIMARY KEY ("id"))`);
    await queryRunner.query(`CREATE INDEX "IDX_2cdd8c9fe25bcdab1c4ea3057b" ON "passkey"  ("user_id") `);
    await queryRunner.query(`ALTER TABLE "passkey" ADD CONSTRAINT "FK_2cdd8c9fe25bcdab1c4ea3057be" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
    await queryRunner.query(`ALTER TABLE "otp_code" DROP CONSTRAINT "FK_602ee2b662a48b9c9955e801d0d"`);
    await queryRunner.query(`DROP INDEX "public"."IDX_bfeac2f6346d0812ce589e2753"`);
    await queryRunner.query(`DROP TABLE "otp_code"`);
  }
}
