import { z } from "zod";

const optionalTrimmedNote = z
  .string()
  .trim()
  .transform((value) => (value.length === 0 ? null : value))
  .nullable()
  .optional();

export const logBatchSchema = z.object({
  stockItemId: z.number().int().positive(),
  quantity: z
    .number()
    .int("Quantity must be a whole number")
    .min(1, "Batch quantity must be at least 1"),
  note: optionalTrimmedNote,
  confirmLarge: z.boolean().optional(),
});

export const adjustStockSchema = z.object({
  stockItemId: z.number().int().positive(),
  delta: z
    .number()
    .int("Adjustment must be a whole number")
    .refine((value) => value !== 0, "Adjustment cannot be zero"),
  note: z.string().trim().min(1, "Note is required for stock adjustments"),
  confirmLarge: z.boolean().optional(),
});

export const convertStockSchema = z
  .object({
    fromStockItemId: z.number().int().positive(),
    fromQuantity: z
      .number()
      .int("Source quantity must be a whole number")
      .min(1, "Source quantity must be at least 1"),
    toStockItemId: z.number().int().positive(),
    toQuantity: z
      .number()
      .int("Target quantity must be a whole number")
      .min(1, "Target quantity must be at least 1"),
    note: optionalTrimmedNote,
    confirmLarge: z.boolean().optional(),
  })
  .refine((data) => data.fromStockItemId !== data.toStockItemId, {
    message: "Source and target stock items must be different",
    path: ["toStockItemId"],
  });

export type LogBatchInput = z.input<typeof logBatchSchema>;

export type AdjustStockInput = z.input<typeof adjustStockSchema>;

export type ConvertStockInput = z.input<typeof convertStockSchema>;
