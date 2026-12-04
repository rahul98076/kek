CREATE TABLE `customers` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`phone` text,
	`alt_phone` text,
	`address` text,
	`notes` text,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `customers_phone_unique` ON `customers` (`phone`);--> statement-breakpoint
CREATE INDEX `customers_name` ON `customers` (`name`);--> statement-breakpoint
CREATE TABLE `order_line_components` (
	`order_line_id` integer NOT NULL,
	`stock_item_id` integer NOT NULL,
	`quantity_per_unit` integer NOT NULL,
	PRIMARY KEY(`order_line_id`, `stock_item_id`),
	FOREIGN KEY (`order_line_id`) REFERENCES `order_lines`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`stock_item_id`) REFERENCES `stock_items`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "order_line_components_quantity_positive" CHECK("order_line_components"."quantity_per_unit" >= 1)
);
--> statement-breakpoint
CREATE TABLE `order_lines` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`order_id` integer NOT NULL,
	`variant_id` integer,
	`name_snapshot` text NOT NULL,
	`quantity` integer NOT NULL,
	`unit_price` integer NOT NULL,
	`is_eggless` integer DEFAULT false NOT NULL,
	`is_custom_box` integer DEFAULT false NOT NULL,
	`notes` text,
	`packed_at` integer,
	`sort_order` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`variant_id`) REFERENCES `variants`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "order_lines_quantity_positive" CHECK("order_lines"."quantity" >= 1),
	CONSTRAINT "order_lines_unit_price_non_negative" CHECK("order_lines"."unit_price" >= 0)
);
--> statement-breakpoint
CREATE INDEX `order_lines_order` ON `order_lines` (`order_id`);--> statement-breakpoint
CREATE TABLE `orders` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`order_no` text NOT NULL,
	`idempotency_key` text,
	`season_id` integer NOT NULL,
	`customer_id` integer NOT NULL,
	`placed_on` text NOT NULL,
	`due_on` text NOT NULL,
	`due_time` text,
	`due_slot` text,
	`fulfilment` text NOT NULL,
	`delivery_address` text,
	`delivery_partner` text,
	`delivery_fee` integer,
	`delivery_fee_mode` text,
	`discount` integer,
	`status` text DEFAULT 'open' NOT NULL,
	`special_requests` text,
	`remarks` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`cancelled_at` integer,
	FOREIGN KEY (`season_id`) REFERENCES `seasons`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`customer_id`) REFERENCES `customers`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "orders_delivery_fee_non_negative" CHECK("orders"."delivery_fee" IS NULL OR "orders"."delivery_fee" >= 0),
	CONSTRAINT "orders_discount_non_negative" CHECK("orders"."discount" IS NULL OR "orders"."discount" >= 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `orders_order_no_unique` ON `orders` (`order_no`);--> statement-breakpoint
CREATE UNIQUE INDEX `orders_idempotency_key_unique` ON `orders` (`idempotency_key`);--> statement-breakpoint
CREATE INDEX `orders_due_on` ON `orders` (`due_on`);--> statement-breakpoint
CREATE INDEX `orders_customer` ON `orders` (`customer_id`);--> statement-breakpoint
CREATE INDEX `orders_season` ON `orders` (`season_id`);--> statement-breakpoint
CREATE TABLE `payments` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`order_id` integer NOT NULL,
	`amount` integer NOT NULL,
	`paid_on` text NOT NULL,
	`method` text NOT NULL,
	`note` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "payments_amount_non_zero" CHECK("payments"."amount" <> 0)
);
--> statement-breakpoint
CREATE INDEX `payments_order` ON `payments` (`order_id`);--> statement-breakpoint
CREATE TABLE `products` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`category` text NOT NULL,
	`notes` text,
	`is_active` integer DEFAULT true NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `products_name_unique` ON `products` (`name`);--> statement-breakpoint
CREATE TABLE `season_variants` (
	`season_id` integer NOT NULL,
	`variant_id` integer NOT NULL,
	PRIMARY KEY(`season_id`, `variant_id`),
	FOREIGN KEY (`season_id`) REFERENCES `seasons`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`variant_id`) REFERENCES `variants`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `seasons` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`order_prefix` text NOT NULL,
	`next_order_seq` integer DEFAULT 1 NOT NULL,
	`starts_on` text,
	`ends_on` text,
	`order_cutoff` text,
	`is_active` integer DEFAULT false NOT NULL,
	CONSTRAINT "seasons_next_order_seq_positive" CHECK("seasons"."next_order_seq" >= 1)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `seasons_order_prefix_unique` ON `seasons` (`order_prefix`);--> statement-breakpoint
CREATE TABLE `settings` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `stock_items` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`unit` text NOT NULL,
	`group` text NOT NULL,
	`is_eggless` integer DEFAULT false NOT NULL,
	`is_active` integer DEFAULT true NOT NULL,
	`eggless_counterpart_id` integer,
	`ref_price` integer,
	`ref_qty` integer,
	`sort_order` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`eggless_counterpart_id`) REFERENCES `stock_items`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "stock_items_ref_pair" CHECK(("stock_items"."ref_price" IS NULL) = ("stock_items"."ref_qty" IS NULL)),
	CONSTRAINT "stock_items_ref_positive" CHECK("stock_items"."ref_price" IS NULL OR ("stock_items"."ref_price" >= 0 AND "stock_items"."ref_qty" >= 1))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `stock_items_name_unique` ON `stock_items` (`name`);--> statement-breakpoint
CREATE TABLE `stock_movements` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`stock_item_id` integer NOT NULL,
	`delta` integer NOT NULL,
	`reason` text NOT NULL,
	`order_line_id` integer,
	`note` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`stock_item_id`) REFERENCES `stock_items`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`order_line_id`) REFERENCES `order_lines`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "stock_movements_delta_non_zero" CHECK("stock_movements"."delta" <> 0)
);
--> statement-breakpoint
CREATE INDEX `stock_movements_item` ON `stock_movements` (`stock_item_id`);--> statement-breakpoint
CREATE TABLE `variant_components` (
	`variant_id` integer NOT NULL,
	`stock_item_id` integer NOT NULL,
	`quantity` integer NOT NULL,
	PRIMARY KEY(`variant_id`, `stock_item_id`),
	FOREIGN KEY (`variant_id`) REFERENCES `variants`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`stock_item_id`) REFERENCES `stock_items`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "variant_components_quantity_positive" CHECK("variant_components"."quantity" >= 1)
);
--> statement-breakpoint
CREATE TABLE `variants` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`product_id` integer NOT NULL,
	`label` text NOT NULL,
	`price` integer NOT NULL,
	`is_eggless` integer DEFAULT false NOT NULL,
	`is_active` integer DEFAULT true NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "variants_price_non_negative" CHECK("variants"."price" >= 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `variants_product_label_eggless` ON `variants` (`product_id`,`label`,`is_eggless`);