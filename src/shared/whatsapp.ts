import type { DeliveryFeeMode, FulfilmentType, StockUnit } from "./domain";
import {
  formatQuantity,
  formatRupees,
  formatTime12h,
  formatWeekdayShortDate,
} from "./format";
import type { OrderMoneySummary } from "./money";
import { DEFAULT_BUSINESS_SETTINGS } from "./settings";
import type { BusinessSettings } from "./settings";

const NON_DIGITS_RE = /\D/gu;
const STANDARD_SLOTS = new Set(["morning", "afternoon", "evening", "night"]);

export interface WhatsAppOrderComponent {
  stockItemName: string;
  stockItemUnit: StockUnit;
  stockItemIsEggless?: boolean;
  quantityPerUnit: number;
}

export interface WhatsAppOrderLine {
  nameSnapshot: string;
  quantity: number;
  unitPrice: number;
  isEggless: boolean;
  isCustomBox: boolean;
  isBox?: boolean;
  components: readonly WhatsAppOrderComponent[];
}

export interface WhatsAppOrderInput {
  orderNo: string;
  dueOn: string;
  dueTime: string | null;
  dueSlot: string | null;
  fulfilment: FulfilmentType;
  deliveryFee: number | null;
  deliveryFeeMode: DeliveryFeeMode | null;
  lines: readonly WhatsAppOrderLine[];
  money: Pick<
    OrderMoneySummary,
    | "discount"
    | "deliveryFeeInTotal"
    | "total"
    | "paid"
    | "balance"
    | "overpaidBy"
    | "isOverpaid"
  >;
}

const formatSlotLabel = (rawSlot: string): string => {
  const trimmed = rawSlot.trim();
  const lower = trimmed.toLowerCase();

  return STANDARD_SLOTS.has(lower) ? lower : trimmed;
};

const formatScheduleLine = (order: WhatsAppOrderInput): string => {
  const fulfilmentLabel =
    order.fulfilment === "delivery" ? "Delivery" : "Pickup";

  const parts: string[] = [formatWeekdayShortDate(order.dueOn)];

  if (order.dueTime !== null && order.dueTime.trim().length > 0) {
    parts.push(formatTime12h(order.dueTime));
  }

  if (order.dueSlot !== null && order.dueSlot.trim().length > 0) {
    parts.push(formatSlotLabel(order.dueSlot));
  }

  return `${fulfilmentLabel}: ${parts.join(", ")}`;
};

const formatLineDisplayName = (line: WhatsAppOrderLine): string => {
  if (line.isEggless && !line.nameSnapshot.toLowerCase().includes("eggless")) {
    return `${line.nameSnapshot} (Eggless)`;
  }

  return line.nameSnapshot;
};

const isBoxLine = (line: WhatsAppOrderLine): boolean =>
  line.isBox === true || line.isCustomBox || line.components.length > 1;

const formatComponentName = (component: WhatsAppOrderComponent): string => {
  if (
    component.stockItemIsEggless === true &&
    !component.stockItemName.toLowerCase().includes("eggless")
  ) {
    return `${component.stockItemName} (Eggless)`;
  }

  return component.stockItemName;
};

const formatItemLines = (lines: readonly WhatsAppOrderLine[]): string[] => {
  const result: string[] = [];

  for (const line of lines) {
    const lineTotal = line.quantity * line.unitPrice;
    const displayName = formatLineDisplayName(line);

    result.push(
      `${line.quantity} × ${displayName} — ${formatRupees(lineTotal)}`
    );

    if (isBoxLine(line) && line.components.length > 0) {
      for (const component of line.components) {
        const qtyLabel = formatQuantity(
          component.quantityPerUnit,
          component.stockItemUnit
        );

        result.push(`  • ${qtyLabel} ${formatComponentName(component)}`);
      }
    }
  }

  return result;
};

const formatMoneyLines = (order: WhatsAppOrderInput): string[] => {
  const result: string[] = [];

  if (order.money.discount > 0) {
    result.push(`Discount: -${formatRupees(order.money.discount)}`);
  }

  if (
    order.deliveryFeeMode === "on_bill" &&
    order.money.deliveryFeeInTotal > 0
  ) {
    result.push(`Delivery: ${formatRupees(order.money.deliveryFeeInTotal)}`);
  } else if (order.deliveryFeeMode === "paid_to_rider") {
    if (order.deliveryFee !== null && order.deliveryFee > 0) {
      result.push(
        `Delivery: ${formatRupees(order.deliveryFee)} (delivery paid to rider)`
      );
    } else {
      result.push("Delivery: paid to rider");
    }
  }

  result.push(
    `Total: ${formatRupees(order.money.total)}`,
    `Paid: ${formatRupees(order.money.paid)}`
  );

  if (order.money.isOverpaid) {
    result.push(`Overpaid by ${formatRupees(order.money.overpaidBy)}`);
  } else {
    result.push(`Balance: ${formatRupees(order.money.balance)}`);
  }

  return result;
};

/**
 * Builds the plain-text WhatsApp order summary (DESIGN.md 8).
 */
export const buildWhatsAppSummary = (
  order: WhatsAppOrderInput,
  settings: Partial<BusinessSettings> = DEFAULT_BUSINESS_SETTINGS
): string => {
  const businessName =
    settings.businessName !== undefined &&
    settings.businessName.trim().length > 0
      ? settings.businessName.trim()
      : DEFAULT_BUSINESS_SETTINGS.businessName;

  const customHeader = settings.whatsappHeader?.trim() ?? "";
  const paymentDetails = settings.paymentDetails?.trim() ?? "";

  const footer =
    settings.whatsappFooter === undefined
      ? DEFAULT_BUSINESS_SETTINGS.whatsappFooter
      : settings.whatsappFooter.trim();

  const headerLine =
    customHeader.length > 0
      ? `${customHeader} — Order ${order.orderNo}`
      : `${businessName} — Order ${order.orderNo}`;

  const sections: string[] = [
    `${headerLine}\n${formatScheduleLine(order)}`,
    formatItemLines(order.lines).join("\n"),
    formatMoneyLines(order).join("\n"),
  ];

  if (paymentDetails.length > 0) {
    sections.push(paymentDetails);
  }

  if (footer.length > 0) {
    sections.push(footer);
  }

  return sections.join("\n\n");
};

/**
 * Normalizes an Indian 10-digit phone number to `91XXXXXXXXXX` for `wa.me` links.
 * Returns null if the phone is missing or not a valid 10-digit number.
 */
export const toWhatsAppPhone = (
  rawPhone: string | null | undefined
): string | null => {
  if (rawPhone === null || rawPhone === undefined) {
    return null;
  }

  const digits = rawPhone.replaceAll(NON_DIGITS_RE, "");

  if (digits.length === 10) {
    return `91${digits}`;
  }

  if (digits.length === 11 && digits.startsWith("0")) {
    return `91${digits.slice(1)}`;
  }

  if (digits.length === 12 && digits.startsWith("91")) {
    return digits;
  }

  return null;
};

/**
 * Builds a `https://wa.me/<phone>?text=<encoded>` link when the phone is a valid 10-digit number.
 */
export const buildWhatsAppUrl = (
  phone: string | null | undefined,
  text: string
): string | null => {
  const normalized = toWhatsAppPhone(phone);

  if (normalized === null) {
    return null;
  }

  return `https://wa.me/${normalized}?text=${encodeURIComponent(text)}`;
};
