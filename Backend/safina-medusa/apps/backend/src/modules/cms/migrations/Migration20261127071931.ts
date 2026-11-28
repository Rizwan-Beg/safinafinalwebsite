import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261127071931 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`create table if not exists "cms_entry" ("id" text not null, "namespace" text not null, "key" text not null, "title" text null, "data" jsonb not null default '{}', "is_active" boolean not null default true, "sort_order" integer not null default 0, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "cms_entry_pkey" primary key ("id"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_cms_entry_deleted_at" ON "cms_entry" ("deleted_at") WHERE deleted_at IS NULL;`);

    this.addSql(`create table if not exists "faq_item" ("id" text not null, "question" text not null, "answer" text not null, "category" text not null default 'General', "sort_order" integer not null default 0, "is_active" boolean not null default true, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "faq_item_pkey" primary key ("id"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_faq_item_deleted_at" ON "faq_item" ("deleted_at") WHERE deleted_at IS NULL;`);

    this.addSql(`create table if not exists "guide_chapter" ("id" text not null, "slug" text not null, "title" text not null, "hero_image" text not null default '', "layouts" jsonb not null default '[]', "sort_order" integer not null default 0, "is_active" boolean not null default true, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "guide_chapter_pkey" primary key ("id"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_guide_chapter_deleted_at" ON "guide_chapter" ("deleted_at") WHERE deleted_at IS NULL;`);
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "cms_entry" cascade;`);

    this.addSql(`drop table if exists "faq_item" cascade;`);

    this.addSql(`drop table if exists "guide_chapter" cascade;`);
  }

}
