import { z } from "zod";

import { PRODUCT_CATEGORIES, STOCK_GROUPS, STOCK_UNITS } from "./domain";

const ISO_DATE_RE = /^(?<year>\d{4})-(?<month>\d{2})-(?<day>\d{2})$/u;
const ORDER_PREFIX_RE = /^[A-Z0-9]+$/u;

export const isValidIsoDate = (value: string): boolean => {
  const match = ISO_DATE_RE.exec(value);

  if (match?.groups === undefined) {
    return false;
  }

  const year = Number(match.groups.year);
  const month = Number(match.groups.month);
  const day = Number(match.groups.day);
  const date = new Date(Date.UTC(year, month - 1, day));

  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
};

export const isoDateSchema = z
  .string()
  .refine(isValidIsoDate, "Use a valid YYYY-MM-DD date");

export const orderPrefixSchema = z
  .string()
  .trim()
  .min(1, "Order prefix is required")
  .max(20, "Order prefix must be 20 characters or fewer")
  .regex(ORDER_PREFIX_RE, "Use uppercase letters and digits only");

const hasUniqueStockItems = (
  components: { stockItemId: number }[]
): boolean => {
  const ids = new Set<number>();

  for (const component of components) {
    if (ids.has(component.stockItemId)) {
      return false;
    }

    ids.add(component.stockItemId);
  }

  return true;
};

export const createStockItemSchema = z
  .object({
    name: z.string().trim().min(1, "Name is required"),
    unit: z.enum(STOCK_UNITS),
    group: z.enum(STOCK_GROUPS),
    isEggless: z.boolean().default(false),
    egglessCounterpartId: z.number().int().positive().nullable().optional(),
    refPrice: z.number().int().min(0).nullable().optional(),
    refQty: z.number().int().min(1).nullable().optional(),
    sortOrder: z.number().int().optional(),
    isActive: z.boolean().default(true),
  })
  .refine(
    (data) =>
      (data.refPrice === null || data.refPrice === undefined) ===
      (data.refQty === null || data.refQty === undefined),
    {
      message: "Reference price and quantity must both be set or both be empty",
      path: ["refPrice"],
    }
  );

export const updateStockItemSchema = z.object({
  name: z.string().trim().min(1, "Name is required").optional(),
  unit: z.enum(STOCK_UNITS).optional(),
  group: z.enum(STOCK_GROUPS).optional(),
  isEggless: z.boolean().optional(),
  egglessCounterpartId: z.number().int().positive().nullable().optional(),
  refPrice: z.number().int().min(0).nullable().optional(),
  refQty: z.number().int().min(1).nullable().optional(),
  sortOrder: z.number().int().optional(),
  isActive: z.boolean().optional(),
});

export const createProductSchema = z.object({
  name: z.string().trim().min(1, "Name is required"),
  category: z.enum(PRODUCT_CATEGORIES),
  notes: z.string().trim().nullable().optional(),
  sortOrder: z.number().int().optional(),
  isActive: z.boolean().default(true),
});

export const updateProductSchema = z.object({
  name: z.string().trim().min(1, "Name is required").optional(),
  category: z.enum(PRODUCT_CATEGORIES).optional(),
  notes: z.string().trim().nullable().optional(),
  sortOrder: z.number().int().optional(),
  isActive: z.boolean().optional(),
});

export const variantComponentInputSchema = z.object({
  stockItemId: z.number().int().positive(),
  quantity: z.number().int().min(1, "Quantity must be at least 1"),
});

export const variantComponentsSchema = z
  .array(variantComponentInputSchema)
  .min(1, "Add at least one component")
  .refine(hasUniqueStockItems, "Each stock item can only appear once");

export const createVariantSchema = z.object({
  label: z.string().trim().min(1, "Label is required"),
  price: z.number().int().min(0, "Price must be 0 or more"),
  isEggless: z.boolean().default(false),
  isActive: z.boolean().default(true),
  sortOrder: z.number().int().optional(),
  includeInActiveSeason: z.boolean().optional(),
  components: variantComponentsSchema,
});

export const updateVariantSchema = z.object({
  label: z.string().trim().min(1, "Label is required").optional(),
  price: z.number().int().min(0, "Price must be 0 or more").optional(),
  isEggless: z.boolean().optional(),
  isActive: z.boolean().optional(),
  sortOrder: z.number().int().optional(),
  components: variantComponentsSchema.optional(),
});

export const createSeasonSchema = z
  .object({
    name: z.string().trim().min(1, "Name is required"),
    orderPrefix: orderPrefixSchema,
    startsOn: isoDateSchema.nullable().optional(),
    endsOn: isoDateSchema.nullable().optional(),
    isActive: z.boolean().default(false),
  })
  .refine(
    (data) =>
      data.startsOn === null ||
      data.startsOn === undefined ||
      data.endsOn === null ||
      data.endsOn === undefined ||
      data.startsOn <= data.endsOn,
    {
      message: "Start date must be on or before end date",
      path: ["endsOn"],
    }
  );

export const updateSeasonSchema = z
  .object({
    name: z.string().trim().min(1, "Name is required").optional(),
    orderPrefix: orderPrefixSchema.optional(),
    startsOn: isoDateSchema.nullable().optional(),
    endsOn: isoDateSchema.nullable().optional(),
    isActive: z.boolean().optional(),
  })
  .refine(
    (data) =>
      data.startsOn === null ||
      data.startsOn === undefined ||
      data.endsOn === null ||
      data.endsOn === undefined ||
      data.startsOn <= data.endsOn,
    {
      message: "Start date must be on or before end date",
      path: ["endsOn"],
    }
  );

export const setSeasonVariantsSchema = z.object({
  variantIds: z.array(z.number().int().positive()),
});

export type CreateStockItemInput = z.input<typeof createStockItemSchema>;

export type UpdateStockItemInput = z.input<typeof updateStockItemSchema>;

export type CreateProductInput = z.input<typeof createProductSchema>;

export type UpdateProductInput = z.input<typeof updateProductSchema>;

export type CreateVariantInput = z.input<typeof createVariantSchema>;

export type UpdateVariantInput = z.input<typeof updateVariantSchema>;

export type CreateSeasonInput = z.input<typeof createSeasonSchema>;

export type UpdateSeasonInput = z.input<typeof updateSeasonSchema>;

export type SetSeasonVariantsInput = z.input<typeof setSeasonVariantsSchema>;
