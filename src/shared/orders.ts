import { z } from "zod";

import { createCustomerSchema } from "./customers";
import {
  DELIVERY_FEE_MODES,
  DELIVERY_PARTNERS,
  FULFILMENT_TYPES,
  PAYMENT_METHODS,
} from "./domain";
import { isoDateSchema } from "./menu";

const TIME_24H_RE = /^(?:[01]\d|2[0-3]):[0-5]\d$/u;

const optionalTrimmedText = z
  .string()
  .trim()
  .transform((value) => (value.length === 0 ? null : value))
  .nullable()
  .optional();

const optionalTimeSchema = z
  .string()
  .trim()
  .transform((value) => (value.length === 0 ? null : value))
  .refine(
    (value) => value === null || TIME_24H_RE.test(value),
    "Use a valid HH:MM time"
  )
  .nullable()
  .optional();

const hasUniqueStockItems = (
  components: readonly { stockItemId: number }[]
): boolean => {
  const seen = new Set<number>();

  for (const component of components) {
    if (seen.has(component.stockItemId)) {
      return false;
    }

    seen.add(component.stockItemId);
  }

  return true;
};

export const orderLineComponentInputSchema = z.object({
  stockItemId: z.number().int().positive(),
  quantityPerUnit: z
    .number()
    .int()
    .min(1, "Component quantity must be at least 1"),
});

export const orderLineInputSchema = z
  .object({
    id: z.number().int().positive().optional(),
    variantId: z.number().int().positive().nullable().optional(),
    nameSnapshot: z.string().trim().min(1).optional(),
    quantity: z.number().int().min(1, "Quantity must be at least 1"),
    unitPrice: z
      .number()
      .int()
      .min(0, "Unit price must be 0 or more")
      .optional(),
    isEggless: z.boolean().optional(),
    isCustomBox: z.boolean().default(false),
    notes: optionalTrimmedText,
    components: z
      .array(orderLineComponentInputSchema)
      .refine(hasUniqueStockItems, "Each stock item can only appear once")
      .optional(),
  })
  .superRefine((line, ctx) => {
    const isCustom = line.variantId === null || line.variantId === undefined;

    if (isCustom) {
      if (line.nameSnapshot === undefined || line.nameSnapshot.length === 0) {
        ctx.addIssue({
          code: "custom",
          message: "Name is required for custom items",
          path: ["nameSnapshot"],
        });
      }

      if (line.unitPrice === undefined) {
        ctx.addIssue({
          code: "custom",
          message: "Unit price is required for custom items",
          path: ["unitPrice"],
        });
      }

      if (
        line.isCustomBox &&
        (line.components === undefined || line.components.length === 0)
      ) {
        ctx.addIssue({
          code: "custom",
          message: "Custom boxes need at least one component",
          path: ["components"],
        });
      }
    } else if (line.components !== undefined && line.components.length === 0) {
      ctx.addIssue({
        code: "custom",
        message: "Menu items and boxes need at least one component",
        path: ["components"],
      });
    }
  });

export const inlineOrderPaymentSchema = z.object({
  amount: z
    .number()
    .int("Amount must be a whole number of rupees")
    .refine((value) => value !== 0, "Payment amount cannot be zero"),
  paidOn: isoDateSchema,
  method: z.enum(PAYMENT_METHODS),
  note: optionalTrimmedText,
});

export const createPaymentSchema = inlineOrderPaymentSchema.extend({
  orderUpdatedAt: z.number().int().positive(),
});

export const updatePaymentSchema = z.object({
  amount: z
    .number()
    .int("Amount must be a whole number of rupees")
    .refine((value) => value !== 0, "Payment amount cannot be zero")
    .optional(),
  paidOn: isoDateSchema.optional(),
  method: z.enum(PAYMENT_METHODS).optional(),
  note: optionalTrimmedText,
  orderUpdatedAt: z.number().int().positive(),
});

const deliveryFieldsRefinement = (
  data: {
    deliveryFee?: number | null;
    deliveryFeeMode?: (typeof DELIVERY_FEE_MODES)[number] | null;
  },
  ctx: z.RefinementCtx
) => {
  if (
    data.deliveryFee !== null &&
    data.deliveryFee !== undefined &&
    data.deliveryFee > 0 &&
    (data.deliveryFeeMode === null || data.deliveryFeeMode === undefined)
  ) {
    ctx.addIssue({
      code: "custom",
      message:
        "Choose whether the delivery fee is added to the bill or paid to the rider",
      path: ["deliveryFeeMode"],
    });
  }
};

export const createOrderSchema = z
  .object({
    idempotencyKey: z.string().trim().min(1).max(128).optional(),
    seasonId: z.number().int().positive().nullable().optional(),
    customerId: z.number().int().positive().optional(),
    newCustomer: createCustomerSchema.optional(),
    placedOn: isoDateSchema.optional(),
    dueOn: isoDateSchema,
    dueTime: optionalTimeSchema,
    dueSlot: optionalTrimmedText,
    fulfilment: z.enum(FULFILMENT_TYPES),
    deliveryAddress: optionalTrimmedText,
    deliveryPartner: z.enum(DELIVERY_PARTNERS).nullable().optional(),
    deliveryFee: z.number().int().min(0).nullable().optional(),
    deliveryFeeMode: z.enum(DELIVERY_FEE_MODES).nullable().optional(),
    discount: z.number().int().min(0).nullable().optional(),
    specialRequests: optionalTrimmedText,
    remarks: optionalTrimmedText,
    lines: z.array(orderLineInputSchema).min(1, "Add at least one item"),
    payments: z.array(inlineOrderPaymentSchema).optional(),
  })
  .superRefine((data, ctx) => {
    const hasCustomerId = data.customerId !== undefined;
    const hasNewCustomer = data.newCustomer !== undefined;

    if (hasCustomerId === hasNewCustomer) {
      ctx.addIssue({
        code: "custom",
        message: "Provide either an existing customer or new customer details",
        path: ["customerId"],
      });
    }

    deliveryFieldsRefinement(data, ctx);
  });

const hasUniqueLineIds = (lines: readonly { id?: number }[]): boolean => {
  const seen = new Set<number>();

  for (const line of lines) {
    if (line.id === undefined) {
      continue;
    }

    if (seen.has(line.id)) {
      return false;
    }

    seen.add(line.id);
  }

  return true;
};

export const updateOrderSchema = z
  .object({
    updatedAt: z.number().int().positive(),
    seasonId: z.number().int().positive(),
    customerId: z.number().int().positive().optional(),
    newCustomer: createCustomerSchema.optional(),
    placedOn: isoDateSchema,
    dueOn: isoDateSchema,
    dueTime: optionalTimeSchema,
    dueSlot: optionalTrimmedText,
    fulfilment: z.enum(FULFILMENT_TYPES),
    deliveryAddress: optionalTrimmedText,
    deliveryPartner: z.enum(DELIVERY_PARTNERS).nullable().optional(),
    deliveryFee: z.number().int().min(0).nullable().optional(),
    deliveryFeeMode: z.enum(DELIVERY_FEE_MODES).nullable().optional(),
    discount: z.number().int().min(0).nullable().optional(),
    specialRequests: optionalTrimmedText,
    remarks: optionalTrimmedText,
    lines: z
      .array(orderLineInputSchema)
      .min(1, "Add at least one item")
      .refine(hasUniqueLineIds, "Duplicate order line IDs are not allowed"),
  })
  .superRefine((data, ctx) => {
    const hasCustomerId = data.customerId !== undefined;
    const hasNewCustomer = data.newCustomer !== undefined;

    if (hasCustomerId === hasNewCustomer) {
      ctx.addIssue({
        code: "custom",
        message: "Provide either an existing customer or new customer details",
        path: ["customerId"],
      });
    }

    deliveryFieldsRefinement(data, ctx);
  });

export const duplicateCheckSchema = z.object({
  customerId: z.number().int().positive().optional(),
  customerName: z.string().trim().optional(),
  customerPhone: z.string().trim().nullable().optional(),
  dueOn: isoDateSchema,
  placedOn: isoDateSchema.optional(),
  excludeOrderId: z.number().int().positive().optional(),
  lines: z.array(
    z.object({
      variantId: z.number().int().positive().nullable(),
      quantity: z.number().int().min(1),
    })
  ),
});

export const orderActionSchema = z.object({
  updatedAt: z.number().int().positive(),
});

export const completeOrderSchema = z.object({
  updatedAt: z.number().int().positive(),
  packRemaining: z.boolean().default(false),
});

export const cancelOrderSchema = z.object({
  updatedAt: z.number().int().positive(),
  returnStock: z.boolean().optional(),
});

export type OrderLineInput = z.input<typeof orderLineInputSchema>;

export type CreateOrderInput = z.input<typeof createOrderSchema>;

export type UpdateOrderInput = z.input<typeof updateOrderSchema>;

export type CreatePaymentInput = z.input<typeof createPaymentSchema>;

export type UpdatePaymentInput = z.input<typeof updatePaymentSchema>;

export type DuplicateCheckInput = z.input<typeof duplicateCheckSchema>;

export type OrderActionInput = z.input<typeof orderActionSchema>;

export type CompleteOrderInput = z.input<typeof completeOrderSchema>;

export type CancelOrderInput = z.input<typeof cancelOrderSchema>;
