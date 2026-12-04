import { z } from "zod";

const optionalTrimmedText = z
  .string()
  .trim()
  .transform((value) => (value.length === 0 ? null : value))
  .nullable()
  .optional();

export const createCustomerSchema = z.object({
  name: z.string().trim().min(1, "Name is required"),
  phone: optionalTrimmedText,
  altPhone: optionalTrimmedText,
  address: optionalTrimmedText,
  notes: optionalTrimmedText,
});

export const updateCustomerSchema = z.object({
  name: z.string().trim().min(1, "Name is required").optional(),
  phone: optionalTrimmedText,
  altPhone: optionalTrimmedText,
  address: optionalTrimmedText,
  notes: optionalTrimmedText,
});

export type CreateCustomerInput = z.input<typeof createCustomerSchema>;

export type UpdateCustomerInput = z.input<typeof updateCustomerSchema>;
