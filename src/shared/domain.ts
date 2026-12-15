export const STOCK_UNITS = ["g", "pc"] as const;

export type StockUnit = (typeof STOCK_UNITS)[number];

export const STOCK_GROUPS = [
  "cake_half",
  "cake_full",
  "box_cake",
  "sweet",
  "chocolate",
  "pieces",
  "baked",
  "drink",
] as const;

export type StockGroup = (typeof STOCK_GROUPS)[number];

export const PRODUCT_CATEGORIES = [
  "cake",
  "sweet",
  "chocolate",
  "baked",
  "box",
  "drink",
  "other",
] as const;

export type ProductCategory = (typeof PRODUCT_CATEGORIES)[number];

export const ORDER_STATUSES = ["open", "completed", "cancelled"] as const;

export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const DERIVED_ORDER_STATUSES = [
  "confirmed",
  "packed",
  "completed",
  "cancelled",
] as const;

export type DerivedOrderStatus = (typeof DERIVED_ORDER_STATUSES)[number];

export const PAYMENT_STATUSES = ["unpaid", "partial", "paid"] as const;

export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export const FULFILMENT_TYPES = ["pickup", "delivery"] as const;

export type FulfilmentType = (typeof FULFILMENT_TYPES)[number];

export const DELIVERY_PARTNERS = ["wefast", "rapido", "other"] as const;

export type DeliveryPartner = (typeof DELIVERY_PARTNERS)[number];

export const DELIVERY_FEE_MODES = ["on_bill", "paid_to_rider"] as const;

export type DeliveryFeeMode = (typeof DELIVERY_FEE_MODES)[number];

export const PAYMENT_METHODS = ["cash", "upi", "bank", "other"] as const;

export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const MOVEMENT_REASONS = [
  "batch",
  "pack",
  "unpack",
  "adjust",
  "convert",
  "restock_cancel",
] as const;

export type MovementReason = (typeof MOVEMENT_REASONS)[number];

export type EgglessMode = "regular" | "eggless" | "mixed";
