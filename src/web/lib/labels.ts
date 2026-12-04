import type {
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
