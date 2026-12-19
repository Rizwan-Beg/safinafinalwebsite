import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261219113000 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `create table if not exists "inventory_adjustment" ("id" text not null, "product_id" text not null, "variant_id" text not null, "inventory_item_id" text not null, "location_id" text not null, "product_title" text not null, "variant_title" text null, "sku" text null, "action" text check ("action" in ('stock_in', 'stock_out', 'adjustment')) not null, "quantity_change" integer not null, "quantity_before" integer not null, "quantity_after" integer not null, "reason" text null, "admin_user_id" text null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "inventory_adjustment_pkey" primary key ("id"));`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_inventory_adjustment_variant_id" ON "inventory_adjustment" ("variant_id") WHERE "deleted_at" IS NULL;`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_inventory_adjustment_created_at" ON "inventory_adjustment" ("created_at") WHERE "deleted_at" IS NULL;`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_inventory_adjustment_deleted_at" ON "inventory_adjustment" ("deleted_at") WHERE "deleted_at" IS NULL;`,
    );
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "inventory_adjustment" cascade;`);
  }
}
