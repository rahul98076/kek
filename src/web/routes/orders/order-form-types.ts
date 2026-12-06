import type {
  OrderDetail,
  ProductWithVariants,
  StockItem,
  VariantWithComponents,
} from "@/lib/api";

import type {
  DeliveryFeeMode,
  DeliveryPartner,
  FulfilmentType,
  PaymentMethod,
} from "../../../shared/domain";
import { isValidIsoDate } from "../../../shared/menu";
import { formatVariantSnapshotName } from "../../../shared/order-logic";

export interface DraftComponent {
  stockItemId: number;
  quantityPerUnit: number;
  quantityText?: string;
}

export interface DraftLine {
  key: string;
  existingLineId?: number;
  variantId: number | null;
  productId: number | null;
  category: ProductWithVariants["category"] | null;
  nameSnapshot: string;
  quantity: number;
  quantityText: string;
  unitPrice: number;
  unitPriceText: string;
  isEggless: boolean;
  isCustomBox: boolean;
  notes: string;
  components: DraftComponent[];
}

export interface DraftPayment {
  key: string;
  amount: string;
  paidOn: string;
  method: PaymentMethod;
  note: string;
  confirmed: boolean;
}

export interface DraftNewCustomer {
  name: string;
  phone: string;
  altPhone: string;
  address: string;
  notes: string;
}

let draftCounter = 0;

export const nextDraftKey = (prefix: string): string => {
  draftCounter += 1;

  return `${prefix}-${draftCounter}`;
};

/**
 * Generates an HTTP-safe UUID v4 idempotency key without requiring `crypto.randomUUID`
 * (which browsers restrict to secure HTTPS contexts; DESIGN.md 11 supports plain HTTP LAN).
 */
export const generateIdempotencyKey = (): string => {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);

  const hex = [...bytes].map((byte) => byte.toString(16).padStart(2, "0"));

  return [
    hex.slice(0, 4).join(""),
    hex.slice(4, 6).join(""),
    hex.slice(6, 8).join(""),
    hex.slice(8, 10).join(""),
    hex.slice(10, 16).join(""),
  ].join("-");
};

export const createLineFromVariant = (
  product: ProductWithVariants,
  variant: VariantWithComponents
): DraftLine => ({
  key: nextDraftKey("line"),
  variantId: variant.id,
  productId: product.id,
  category: product.category,
  nameSnapshot: formatVariantSnapshotName(
    product.name,
    variant.label,
    variant.isEggless
  ),
  quantity: 1,
  quantityText: "1",
  unitPrice: variant.price,
  unitPriceText: String(variant.price),
  isEggless: variant.isEggless,
  isCustomBox: false,
  notes: "",
  components: variant.components.map((component) => ({
    stockItemId: component.stockItemId,
    quantityPerUnit: component.quantity,
  })),
});

export const createCustomBoxLine = (): DraftLine => ({
  key: nextDraftKey("line"),
  variantId: null,
  productId: null,
  category: "box",
  nameSnapshot: "Custom Box",
  quantity: 1,
  quantityText: "1",
  unitPrice: 0,
  unitPriceText: "0",
  isEggless: false,
  isCustomBox: true,
  notes: "",
  components: [],
});

export const createCustomBoxFromTemplate = (
  product: ProductWithVariants,
  variant: VariantWithComponents
): DraftLine => ({
  key: nextDraftKey("line"),
  variantId: null,
  productId: null,
  category: "box",
  nameSnapshot: `Custom ${product.name} (${variant.label})`,
  quantity: 1,
  quantityText: "1",
  unitPrice: variant.price,
  unitPriceText: String(variant.price),
  isEggless: variant.isEggless,
  isCustomBox: true,
  notes: "",
  components: variant.components.map((component) => ({
    stockItemId: component.stockItemId,
    quantityPerUnit: component.quantity,
  })),
});

export const createCustomItemLine = (): DraftLine => ({
  key: nextDraftKey("line"),
  variantId: null,
  productId: null,
  category: "other",
  nameSnapshot: "",
  quantity: 1,
  quantityText: "1",
  unitPrice: 0,
  unitPriceText: "0",
  isEggless: false,
  isCustomBox: false,
  notes: "",
  components: [],
});

export interface EgglessSwapResult {
  components: DraftComponent[];
  swappedCount: number;
}

export const buildEgglessCounterpartMap = (
  stockItems: readonly StockItem[]
): Map<number, number> => {
  const byId = new Map(stockItems.map((item) => [item.id, item]));
  const egglessTargetByRegularId = new Map<number, number>();

  for (const item of stockItems) {
    if (item.egglessCounterpartId === null) {
      continue;
    }

    const counterpart = byId.get(item.egglessCounterpartId);

    if (counterpart === undefined) {
      continue;
    }

    if (!item.isEggless && counterpart.isEggless) {
      egglessTargetByRegularId.set(item.id, counterpart.id);
    } else if (item.isEggless && !counterpart.isEggless) {
      egglessTargetByRegularId.set(counterpart.id, item.id);
    }
  }

  return egglessTargetByRegularId;
};

export const applyEgglessSwap = (
  components: readonly DraftComponent[],
  egglessTargetByRegularId: ReadonlyMap<number, number>
): EgglessSwapResult => {
  const merged = new Map<number, number>();
  const order: number[] = [];
  let swappedCount = 0;

  for (const component of components) {
    const egglessId = egglessTargetByRegularId.get(component.stockItemId);
    let targetId = component.stockItemId;

    if (egglessId !== undefined) {
      targetId = egglessId;
      swappedCount += 1;
    }

    if (!merged.has(targetId)) {
      order.push(targetId);
    }

    merged.set(
      targetId,
      (merged.get(targetId) ?? 0) + component.quantityPerUnit
    );
  }

  return {
    components: order.map((stockItemId) => ({
      stockItemId,
      quantityPerUnit: merged.get(stockItemId) ?? 1,
    })),
    swappedCount,
  };
};

export const hydrateDraftLinesFromOrder = (
  order: OrderDetail,
  products: readonly ProductWithVariants[]
): DraftLine[] => {
  const productByVariantId = new Map<number, ProductWithVariants>();

  for (const product of products) {
    for (const variant of product.variants) {
      productByVariantId.set(variant.id, product);
    }
  }

  return order.lines.map((line) => {
    const product =
      line.variantId === null
        ? undefined
        : productByVariantId.get(line.variantId);

    return {
      key: `existing-${line.id}`,
      existingLineId: line.id,
      variantId: line.variantId,
      productId: product?.id ?? null,
      category: product?.category ?? (line.isCustomBox ? "box" : "other"),
      nameSnapshot: line.nameSnapshot,
      quantity: line.quantity,
      quantityText: String(line.quantity),
      unitPrice: line.unitPrice,
      unitPriceText: String(line.unitPrice),
      isEggless: line.isEggless,
      isCustomBox: line.isCustomBox,
      notes: line.notes ?? "",
      components: line.components.map((component) => ({
        stockItemId: component.stockItemId,
        quantityPerUnit: component.quantityPerUnit,
      })),
    };
  });
};

export const parseOptionalNonNegInt = (raw: string): number | null => {
  const trimmed = raw.trim();

  if (trimmed.length === 0) {
    return null;
  }

  const parsed = Number(trimmed);

  if (!Number.isInteger(parsed) || parsed < 0) {
    return null;
  }

  return parsed;
};

export const parsePositiveInt = (raw: string): number | null => {
  const parsed = parseOptionalNonNegInt(raw);

  if (parsed === null || parsed < 1) {
    return null;
  }

  return parsed;
};

export interface OrderFormStateSnapshot {
  isEdit: boolean;
  seasonId: string;
  selectedCustomerId: number | null;
  isCreatingNewCustomer: boolean;
  newCustomer: DraftNewCustomer;
  placedOn: string;
  dueOn: string;
  dueTime: string;
  dueSlot: string;
  fulfilment: FulfilmentType;
  deliveryAddress: string;
  deliveryPartner: DeliveryPartner | "";
  deliveryFee: string;
  deliveryFeeMode: DeliveryFeeMode;
  discount: string;
  specialRequests: string;
  remarks: string;
  lines: readonly DraftLine[];
  draftPayments: readonly DraftPayment[];
  subtotal: number;
}

export interface ValidatedOrderPayload {
  seasonId: number | null;
  customerId: number | undefined;
  newCustomer:
    | {
        name: string;
        phone: string | null;
        altPhone: string | null;
        address: string | null;
        notes: string | null;
      }
    | undefined;
  placedOn: string;
  dueOn: string;
  dueTime: string | null;
  dueSlot: string | null;
  fulfilment: FulfilmentType;
  deliveryAddress: string | null;
  deliveryPartner: DeliveryPartner | null;
  deliveryFee: number | null;
  deliveryFeeMode: DeliveryFeeMode | null;
  discount: number | null;
  specialRequests: string | null;
  remarks: string | null;
  lines: {
    id?: number;
    variantId: number | null;
    nameSnapshot: string;
    quantity: number;
    unitPrice: number;
    isEggless: boolean;
    isCustomBox: boolean;
    notes: string | null;
    components: DraftComponent[];
  }[];
  payments: {
    amount: number;
    paidOn: string;
    method: PaymentMethod;
    note: string | null;
  }[];
}

export type OrderPayloadBuildResult =
  | { ok: true; payload: ValidatedOrderPayload }
  | { ok: false; error: string };

const validateDraftLines = (
  lines: readonly DraftLine[]
):
  | { ok: true; lines: ValidatedOrderPayload["lines"] }
  | { ok: false; error: string } => {
  if (lines.length === 0) {
    return { ok: false, error: "Add at least one item" };
  }

  const mapped: ValidatedOrderPayload["lines"] = [];

  for (const line of lines) {
    const trimmedName = line.nameSnapshot.trim();

    if (line.variantId === null && trimmedName.length === 0) {
      return { ok: false, error: "Every custom item needs a name" };
    }

    if (
      (line.isCustomBox || line.variantId !== null) &&
      line.components.length === 0
    ) {
      return {
        ok: false,
        error: `"${trimmedName || "Item"}" needs at least one component`,
      };
    }

    const parsedQuantity = parsePositiveInt(line.quantityText);

    if (parsedQuantity === null) {
      return {
        ok: false,
        error: `Quantity for "${trimmedName || "item"}" must be a whole number (1 or more)`,
      };
    }

    const parsedUnitPrice = parseOptionalNonNegInt(line.unitPriceText);

    if (parsedUnitPrice === null) {
      return {
        ok: false,
        error: `Unit price for "${trimmedName || "item"}" must be a whole number of rupees (0 or more)`,
      };
    }

    const validatedComponents: {
      stockItemId: number;
      quantityPerUnit: number;
    }[] = [];

    for (const component of line.components) {
      const parsedComponentQty = parsePositiveInt(
        component.quantityText ?? String(component.quantityPerUnit)
      );

      if (parsedComponentQty === null) {
        return {
          ok: false,
          error: `Every component amount for "${trimmedName || "item"}" must be a whole number (1 or more)`,
        };
      }

      validatedComponents.push({
        stockItemId: component.stockItemId,
        quantityPerUnit: parsedComponentQty,
      });
    }

    const item: ValidatedOrderPayload["lines"][number] = {
      variantId: line.variantId,
      nameSnapshot: trimmedName,
      quantity: parsedQuantity,
      unitPrice: parsedUnitPrice,
      isEggless: line.isEggless,
      isCustomBox: line.isCustomBox,
      notes: line.notes.trim() || null,
      components: validatedComponents,
    };

    if (line.existingLineId !== undefined) {
      item.id = line.existingLineId;
    }

    mapped.push(item);
  }

  return { ok: true, lines: mapped };
};

const validateDraftPayments = (
  isEdit: boolean,
  draftPayments: readonly DraftPayment[]
):
  | { ok: true; payments: ValidatedOrderPayload["payments"] }
  | { ok: false; error: string } => {
  if (isEdit) {
    return { ok: true, payments: [] };
  }

  const payments: ValidatedOrderPayload["payments"] = [];

  for (const payment of draftPayments) {
    if (!payment.confirmed) {
      return {
        ok: false,
        error: "Press OK on the advance payment, or remove it",
      };
    }

    const amount = Number(payment.amount.trim());

    if (!Number.isInteger(amount) || amount === 0) {
      return {
        ok: false,
        error: "Every payment needs a non-zero whole number amount",
      };
    }

    payments.push({
      amount,
      paidOn: payment.paidOn,
      method: payment.method,
      note: payment.note.trim() || null,
    });
  }

  return { ok: true, payments };
};

const validateMoneyFields = (
  state: OrderFormStateSnapshot
):
  | { ok: true; discount: number | null; deliveryFee: number | null }
  | { ok: false; error: string } => {
  const discountTrimmed = state.discount.trim();

  const parsedDiscount =
    discountTrimmed.length === 0
      ? null
      : parseOptionalNonNegInt(state.discount);

  if (discountTrimmed.length > 0 && parsedDiscount === null) {
    return {
      ok: false,
      error: "Discount must be a whole number of rupees (0 or more)",
    };
  }

  if (parsedDiscount !== null && parsedDiscount > state.subtotal) {
    return { ok: false, error: "Discount cannot exceed subtotal" };
  }

  const isDelivery = state.fulfilment === "delivery";
  const feeTrimmed = state.deliveryFee.trim();

  const parsedFee =
    isDelivery && feeTrimmed.length > 0
      ? parseOptionalNonNegInt(state.deliveryFee)
      : null;

  if (isDelivery && feeTrimmed.length > 0 && parsedFee === null) {
    return {
      ok: false,
      error: "Delivery fee must be a whole number of rupees (0 or more)",
    };
  }

  return { ok: true, discount: parsedDiscount, deliveryFee: parsedFee };
};

const buildCustomerFields = (
  state: OrderFormStateSnapshot
):
  | {
      ok: true;
      customerId: number | undefined;
      newCustomer: ValidatedOrderPayload["newCustomer"];
    }
  | { ok: false; error: string } => {
  if (!state.isCreatingNewCustomer) {
    if (state.selectedCustomerId === null) {
      return { ok: false, error: "Select a customer or create a new customer" };
    }

    return {
      ok: true,
      customerId: state.selectedCustomerId,
      newCustomer: undefined,
    };
  }

  const trimmedName = state.newCustomer.name.trim();

  if (trimmedName.length === 0) {
    return { ok: false, error: "New customer name is required" };
  }

  return {
    ok: true,
    customerId: undefined,
    newCustomer: {
      name: trimmedName,
      phone: state.newCustomer.phone.trim() || null,
      altPhone: state.newCustomer.altPhone.trim() || null,
      address: state.newCustomer.address.trim() || null,
      notes: state.newCustomer.notes.trim() || null,
    },
  };
};

const parseSeasonField = (
  seasonId: string
): { ok: true; seasonId: number | null } | { ok: false; error: string } => {
  if (seasonId.length === 0) {
    return { ok: true, seasonId: null };
  }

  const parsed = Number(seasonId);

  if (!Number.isInteger(parsed) || parsed <= 0) {
    return { ok: false, error: "Select a valid season" };
  }

  return { ok: true, seasonId: parsed };
};

export const buildValidatedOrderPayload = (
  state: OrderFormStateSnapshot
): OrderPayloadBuildResult => {
  const customerResult = buildCustomerFields(state);

  if (!customerResult.ok) {
    return customerResult;
  }

  if (!isValidIsoDate(state.placedOn)) {
    return { ok: false, error: "Placed date is required" };
  }

  if (!isValidIsoDate(state.dueOn)) {
    return { ok: false, error: "Due date is required" };
  }

  const seasonResult = parseSeasonField(state.seasonId);

  if (!seasonResult.ok) {
    return seasonResult;
  }

  const lineResult = validateDraftLines(state.lines);

  if (!lineResult.ok) {
    return lineResult;
  }

  const moneyResult = validateMoneyFields(state);

  if (!moneyResult.ok) {
    return moneyResult;
  }

  const paymentResult = validateDraftPayments(
    state.isEdit,
    state.draftPayments
  );

  if (!paymentResult.ok) {
    return paymentResult;
  }

  const isDelivery = state.fulfilment === "delivery";

  return {
    ok: true,
    payload: {
      seasonId: seasonResult.seasonId,
      customerId: customerResult.customerId,
      newCustomer: customerResult.newCustomer,
      placedOn: state.placedOn,
      dueOn: state.dueOn,
      dueTime: state.dueTime.trim() || null,
      dueSlot: state.dueSlot.trim() || null,
      fulfilment: state.fulfilment,
      deliveryAddress: isDelivery ? state.deliveryAddress.trim() || null : null,
      deliveryPartner:
        isDelivery && state.deliveryPartner !== ""
          ? state.deliveryPartner
          : null,
      deliveryFee: moneyResult.deliveryFee,
      deliveryFeeMode:
        isDelivery &&
        moneyResult.deliveryFee !== null &&
        moneyResult.deliveryFee > 0
          ? state.deliveryFeeMode
          : null,
      discount: moneyResult.discount,
      specialRequests: state.specialRequests.trim() || null,
      remarks: state.remarks.trim() || null,
      lines: lineResult.lines,
      payments: paymentResult.payments,
    },
  };
};
