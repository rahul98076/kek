import type {
  DeliveryFeeMode,
  DeliveryPartner,
  DerivedOrderStatus,
  FulfilmentType,
  MovementReason,
  PaymentMethod,
  PaymentStatus,
  ProductCategory,
  StockGroup,
  StockUnit,
} from "../../shared/domain";

export const PRODUCT_CATEGORY_LABELS: Record<ProductCategory, string> = {
  cake: "Cakes",
  sweet: "Sweets",
  chocolate: "Chocolates",
  baked: "Baked treats",
  box: "Assorted boxes",
  drink: "Drinks",
  other: "Other",
};

export const STOCK_GROUP_LABELS: Record<StockGroup, string> = {
  cake_half: "Cakes, 1/2 kg bar",
  cake_full: "Cakes, 1 kg square",
  box_cake: "Box cake",
  sweet: "Sweets",
  chocolate: "Chocolates",
  pieces: "Pieces",
  baked: "Baked treats",
  drink: "Drinks",
};

export const STOCK_UNIT_LABELS: Record<StockUnit, string> = {
  g: "Grams (g)",
  pc: "Pieces (pc)",
};

export const DERIVED_ORDER_STATUS_LABELS: Record<DerivedOrderStatus, string> = {
  confirmed: "Confirmed",
  packed: "Packed",
  completed: "Completed",
  cancelled: "Cancelled",
};

export const PAYMENT_STATUS_LABELS: Record<PaymentStatus, string> = {
  unpaid: "Unpaid",
  partial: "Partial",
  paid: "Paid",
};

export const FULFILMENT_LABELS: Record<FulfilmentType, string> = {
  pickup: "Pickup",
  delivery: "Delivery",
};

export const DELIVERY_PARTNER_LABELS: Record<DeliveryPartner, string> = {
  wefast: "Wefast",
  rapido: "Rapido",
  other: "Other",
};

export const DELIVERY_FEE_MODE_LABELS: Record<DeliveryFeeMode, string> = {
  on_bill: "Add to bill",
  paid_to_rider: "Customer pays rider",
};

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  cash: "Cash",
  upi: "UPI",
  bank: "Bank transfer",
  other: "Other",
};

export const MOVEMENT_REASON_LABELS: Record<MovementReason, string> = {
  batch: "Batch",
  pack: "Pack",
  unpack: "Unpack",
  adjust: "Adjust",
  convert: "Convert",
  restock_cancel: "Restock (cancel)",
};
