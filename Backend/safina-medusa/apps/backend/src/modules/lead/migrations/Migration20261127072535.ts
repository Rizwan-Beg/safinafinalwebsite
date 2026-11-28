import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261127072535 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`create table if not exists "lead_submission" ("id" text not null, "type" text not null, "status" text not null default 'New', "name" text null, "email" text not null, "phone" text null, "subject" text null, "message" text null, "payload" jsonb null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "lead_submission_pkey" primary key ("id"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_lead_submission_deleted_at" ON "lead_submission" ("deleted_at") WHERE deleted_at IS NULL;`);
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "lead_submission" cascade;`);
  }

}
