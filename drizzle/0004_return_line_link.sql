ALTER TABLE "sale_return_items" DROP CONSTRAINT "sale_return_items_sale_item_id_sale_items_id_fk";
--> statement-breakpoint
ALTER TABLE "sale_return_items" ALTER COLUMN "sale_item_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "sale_return_items" ADD CONSTRAINT "sale_return_items_sale_item_id_sale_items_id_fk" FOREIGN KEY ("sale_item_id") REFERENCES "public"."sale_items"("id") ON DELETE set null ON UPDATE no action;