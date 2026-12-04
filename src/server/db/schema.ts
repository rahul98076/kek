import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";
import type { AnySQLiteColumn } from "drizzle-orm/sqlite-core";

import {
  DELIVERY_FEE_MODES,
  DELIVERY_PARTNERS,
  FULFILMENT_TYPES,
  MOVEMENT_REASONS,
  ORDER_STATUSES,
  PAYMENT_METHODS,
  PRODUCT_CATEGORIES,
  STOCK_GROUPS,
  STOCK_UNITS,
} from "../../shared/domain";

const createdAt = () =>
  integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date());

export const seasons = sqliteTable(
  "seasons",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    name: text("name").notNull(),
    orderPrefix: text("order_prefix").notNull().unique(),
    nextOrderSeq: integer("next_order_seq").notNull().default(1),
    startsOn: text("starts_on"),
    endsOn: text("ends_on"),
    orderCutoff: text("order_cutoff"),
    isActive: integer("is_active", { mode: "boolean" })
      .notNull()
      .default(false),
  },
  (t) => [check("seasons_next_order_seq_positive", sql`${t.nextOrderSeq} >= 1`)]
);

export const stockItems = sqliteTable(
  "stock_items",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    name: text("name").notNull().unique(),
    unit: text("unit", { enum: STOCK_UNITS }).notNull(),
    group: text("group", { enum: STOCK_GROUPS }).notNull(),
    isEggless: integer("is_eggless", { mode: "boolean" })
      .notNull()
      .default(false),
    isActive: integer("is_active", { mode: "boolean" }).notNull().default(true),
    egglessCounterpartId: integer("eggless_counterpart_id").references(
      (): AnySQLiteColumn => stockItems.id
    ),
    refPrice: integer("ref_price"),
    refQty: integer("ref_qty"),
    sortOrder: integer("sort_order").notNull().default(0),
  },
  (t) => [
    check(
      "stock_items_ref_pair",
      sql`(${t.refPrice} IS NULL) = (${t.refQty} IS NULL)`
    ),
    check(
      "stock_items_ref_positive",
      sql`${t.refPrice} IS NULL OR (${t.refPrice} >= 0 AND ${t.refQty} >= 1)`
    ),
  ]
);

export const products = sqliteTable("products", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull().unique(),
  category: text("category", { enum: PRODUCT_CATEGORIES }).notNull(),
  notes: text("notes"),
  isActive: integer("is_active", { mode: "boolean" }).notNull().default(true),
  sortOrder: integer("sort_order").notNull().default(0),
});

export const variants = sqliteTable(
  "variants",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    productId: integer("product_id")
      .notNull()
      .references(() => products.id),
    label: text("label").notNull(),
    price: integer("price").notNull(),
    isEggless: integer("is_eggless", { mode: "boolean" })
      .notNull()
      .default(false),
    isActive: integer("is_active", { mode: "boolean" }).notNull().default(true),
    sortOrder: integer("sort_order").notNull().default(0),
  },
  (t) => [
    uniqueIndex("variants_product_label_eggless").on(
      t.productId,
      t.label,
      t.isEggless
    ),
    check("variants_price_non_negative", sql`${t.price} >= 0`),
  ]
);

export const variantComponents = sqliteTable(
  "variant_components",
  {
    variantId: integer("variant_id")
      .notNull()
      .references(() => variants.id, { onDelete: "cascade" }),
    stockItemId: integer("stock_item_id")
      .notNull()
      .references(() => stockItems.id),
    quantity: integer("quantity").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.variantId, t.stockItemId] }),
    check("variant_components_quantity_positive", sql`${t.quantity} >= 1`),
  ]
);

export const seasonVariants = sqliteTable(
  "season_variants",
  {
    seasonId: integer("season_id")
      .notNull()
      .references(() => seasons.id, { onDelete: "cascade" }),
    variantId: integer("variant_id")
      .notNull()
      .references(() => variants.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.seasonId, t.variantId] })]
);

export const customers = sqliteTable(
  "customers",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    name: text("name").notNull(),
    phone: text("phone").unique(),
    altPhone: text("alt_phone"),
    address: text("address"),
    notes: text("notes"),
    createdAt: createdAt(),
  },
  (t) => [index("customers_name").on(t.name)]
);

export const orders = sqliteTable(
  "orders",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    orderNo: text("order_no").notNull().unique(),
    idempotencyKey: text("idempotency_key").unique(),
    seasonId: integer("season_id")
      .notNull()
      .references(() => seasons.id),
    customerId: integer("customer_id")
      .notNull()
      .references(() => customers.id),
    placedOn: text("placed_on").notNull(),
    dueOn: text("due_on").notNull(),
    dueTime: text("due_time"),
    dueSlot: text("due_slot"),
    fulfilment: text("fulfilment", { enum: FULFILMENT_TYPES }).notNull(),
    deliveryAddress: text("delivery_address"),
    deliveryPartner: text("delivery_partner", { enum: DELIVERY_PARTNERS }),
    deliveryFee: integer("delivery_fee"),
    deliveryFeeMode: text("delivery_fee_mode", { enum: DELIVERY_FEE_MODES }),
    discount: integer("discount"),
    status: text("status", { enum: ORDER_STATUSES }).notNull().default("open"),
    specialRequests: text("special_requests"),
    remarks: text("remarks"),
    createdAt: createdAt(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" })
      .notNull()
      .$defaultFn(() => new Date()),
    cancelledAt: integer("cancelled_at", { mode: "timestamp_ms" }),
  },
  (t) => [
    index("orders_due_on").on(t.dueOn),
    index("orders_customer").on(t.customerId),
    index("orders_season").on(t.seasonId),
    check(
      "orders_delivery_fee_non_negative",
      sql`${t.deliveryFee} IS NULL OR ${t.deliveryFee} >= 0`
    ),
    check(
      "orders_discount_non_negative",
      sql`${t.discount} IS NULL OR ${t.discount} >= 0`
    ),
  ]
);

export const orderLines = sqliteTable(
  "order_lines",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    orderId: integer("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    variantId: integer("variant_id").references(() => variants.id),
    nameSnapshot: text("name_snapshot").notNull(),
    quantity: integer("quantity").notNull(),
    unitPrice: integer("unit_price").notNull(),
    isEggless: integer("is_eggless", { mode: "boolean" })
      .notNull()
      .default(false),
    isCustomBox: integer("is_custom_box", { mode: "boolean" })
      .notNull()
      .default(false),
    notes: text("notes"),
    packedAt: integer("packed_at", { mode: "timestamp_ms" }),
    sortOrder: integer("sort_order").notNull().default(0),
  },
  (t) => [
    index("order_lines_order").on(t.orderId),
    check("order_lines_quantity_positive", sql`${t.quantity} >= 1`),
    check("order_lines_unit_price_non_negative", sql`${t.unitPrice} >= 0`),
  ]
);

export const orderLineComponents = sqliteTable(
  "order_line_components",
  {
    orderLineId: integer("order_line_id")
      .notNull()
      .references(() => orderLines.id, { onDelete: "cascade" }),
    stockItemId: integer("stock_item_id")
      .notNull()
      .references(() => stockItems.id),
    quantityPerUnit: integer("quantity_per_unit").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.orderLineId, t.stockItemId] }),
    check(
      "order_line_components_quantity_positive",
      sql`${t.quantityPerUnit} >= 1`
    ),
  ]
);

export const payments = sqliteTable(
  "payments",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    orderId: integer("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    amount: integer("amount").notNull(),
    paidOn: text("paid_on").notNull(),
    method: text("method", { enum: PAYMENT_METHODS }).notNull(),
    note: text("note"),
    createdAt: createdAt(),
  },
  (t) => [
    index("payments_order").on(t.orderId),
    check("payments_amount_non_zero", sql`${t.amount} <> 0`),
  ]
);

export const stockMovements = sqliteTable(
  "stock_movements",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    stockItemId: integer("stock_item_id")
      .notNull()
      .references(() => stockItems.id),
    delta: integer("delta").notNull(),
    reason: text("reason", { enum: MOVEMENT_REASONS }).notNull(),
    orderLineId: integer("order_line_id").references(() => orderLines.id, {
      onDelete: "set null",
    }),
    note: text("note"),
    createdAt: createdAt(),
  },
  (t) => [
    index("stock_movements_item").on(t.stockItemId),
    check("stock_movements_delta_non_zero", sql`${t.delta} <> 0`),
  ]
);

export const settings = sqliteTable("settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
});
