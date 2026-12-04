import type { DeliveryFeeMode, PaymentStatus } from "./domain";

export interface MoneyLineInput {
  quantity: number;
  unitPrice: number;
}

export interface MoneyPaymentInput {
  amount: number;
}

export interface OrderMoneyInput {
  lines: readonly MoneyLineInput[];
  discount: number | null;
  deliveryFee: number | null;
  deliveryFeeMode: DeliveryFeeMode | null;
  payments: readonly MoneyPaymentInput[];
}

export interface OrderMoneySummary {
  subtotal: number;
  discount: number;
  deliveryFeeInTotal: number;
  total: number;
  paid: number;
  balance: number;
  overpaidBy: number;
  isOverpaid: boolean;
  paymentStatus: PaymentStatus;
}

export interface BoxPriceComponentInput {
  quantity: number;
  refPrice: number | null;
  refQty: number | null;
}

export interface SuggestedBoxPriceResult {
  suggestedPrice: number;
  pricedCount: number;
  skippedCount: number;
}

const derivePaymentStatus = (paid: number, total: number): PaymentStatus => {
  if (paid >= total) {
    return "paid";
  }

  if (paid <= 0) {
    return "unpaid";
  }

  return "partial";
};

/**
 * Computes order totals and payment status in integer rupees (DESIGN.md 6, 6.1).
 */
export const computeOrderMoney = (
  input: OrderMoneyInput
): OrderMoneySummary => {
  let subtotal = 0;

  for (const line of input.lines) {
    subtotal += line.quantity * line.unitPrice;
  }

  const rawDiscount = input.discount ?? 0;
  const discount = Math.max(0, Math.min(subtotal, rawDiscount));

  const deliveryFeeInTotal =
    input.deliveryFeeMode === "on_bill"
      ? Math.max(0, input.deliveryFee ?? 0)
      : 0;

  const total = subtotal - discount + deliveryFeeInTotal;

  let paid = 0;

  for (const payment of input.payments) {
    paid += payment.amount;
  }

  const balance = total - paid;
  const overpaidBy = balance < 0 ? -balance : 0;
  const isOverpaid = balance < 0;
  const paymentStatus = derivePaymentStatus(paid, total);

  return {
    subtotal,
    discount,
    deliveryFeeInTotal,
    total,
    paid,
    balance,
    overpaidBy,
    isOverpaid,
    paymentStatus,
  };
};

interface BigIntRatio {
  num: bigint;
  den: bigint;
}

const DECIMAL_RE = /^(?<int>\d*)(?:\.(?<frac>\d*))?(?:e(?<exp>[+-]?\d+))?$/iu;
const LEADING_ZEROS_RE = /^0+/u;

const parsePositiveDecimalRatio = (rawInput: string): BigIntRatio | null => {
  const trimmed = rawInput.trim();

  if (trimmed.length === 0 || trimmed.startsWith("-")) {
    return null;
  }

  const normalized = trimmed.startsWith("+") ? trimmed.slice(1) : trimmed;
  const match = DECIMAL_RE.exec(normalized);

  if (match?.groups === undefined) {
    return null;
  }

  const intPart = match.groups.int ?? "";
  const fracPart = match.groups.frac ?? "";

  if (intPart.length === 0 && fracPart.length === 0) {
    return null;
  }

  const exponent =
    match.groups.exp === undefined ? 0 : Math.trunc(Number(match.groups.exp));

  const digits = `${intPart}${fracPart}`.replace(LEADING_ZEROS_RE, "");

  if (digits.length === 0) {
    return { num: 0n, den: 1n };
  }

  const totalShift = exponent - fracPart.length;
  const approxOrder = digits.length + totalShift;

  if (approxOrder > 3) {
    return { num: 100n, den: 1n };
  }

  if (approxOrder < -20) {
    return { num: 0n, den: 1n };
  }

  let num = BigInt(digits);
  let den = 1n;

  if (totalShift >= 0) {
    num *= 10n ** BigInt(totalShift);
  } else {
    den = 10n ** BigInt(-totalShift);
  }

  return { num, den };
};

/**
 * Converts a percentage discount to integer rupees once, rounding half up (DESIGN.md 6.1).
 * Accepts either a number or raw decimal string to preserve full entered precision
 * and rounds only once at the final rupee result. Clamped to [0, subtotal].
 */
export const percentToRupees = (
  subtotal: number,
  percent: number | string
): number => {
  if (!Number.isFinite(subtotal) || subtotal <= 0) {
    return 0;
  }

  const ratio = parsePositiveDecimalRatio(String(percent));

  if (ratio === null || ratio.num <= 0n) {
    return 0;
  }

  const safeSubtotal = Math.trunc(subtotal);

  if (ratio.num >= ratio.den * 100n) {
    return safeSubtotal;
  }

  const numerator = BigInt(safeSubtotal) * ratio.num;
  const denominator = ratio.den * 100n;
  const rounded = (numerator * 2n + denominator) / (2n * denominator);

  return Math.min(safeSubtotal, Number(rounded));
};

/**
 * Splits `totalGrams` evenly across `count` items (DESIGN.md 6.1):
 * each item gets floor(total / count), and the remainder goes 1 g each in listed order.
 */
export const splitGrams = (totalGrams: number, count: number): number[] => {
  if (!Number.isInteger(count) || count <= 0) {
    return [];
  }

  const safeTotal = Math.max(0, Math.trunc(totalGrams));
  const base = Math.floor(safeTotal / count);
  const remainder = safeTotal % count;
  const parts: number[] = [];

  for (let index = 0; index < count; index += 1) {
    parts.push(base + (index < remainder ? 1 : 0));
  }

  return parts;
};

const gcdBigInt = (a: bigint, b: bigint): bigint => {
  let left = a < 0n ? -a : a;
  let right = b < 0n ? -b : b;

  while (right !== 0n) {
    const temp = left % right;
    left = right;
    right = temp;
  }

  return left;
};

/**
 * Calculates a suggested custom box price in integer rupees (DESIGN.md 6.1):
 * multiplies all priced components first using exact rational arithmetic,
 * divides once at the end, and rounds half up. Components without a valid
 * reference price/quantity are skipped and counted.
 */
export const suggestCustomBoxPrice = (
  components: readonly BoxPriceComponentInput[]
): SuggestedBoxPriceResult => {
  let totalNum = 0n;
  let totalDen = 1n;
  let pricedCount = 0;
  let skippedCount = 0;

  for (const component of components) {
    if (
      component.refPrice === null ||
      component.refQty === null ||
      component.refPrice < 0 ||
      component.refQty < 1
    ) {
      skippedCount += 1;
      continue;
    }

    const num = BigInt(component.quantity) * BigInt(component.refPrice);
    const den = BigInt(component.refQty);

    totalNum = totalNum * den + num * totalDen;
    totalDen *= den;

    const divisor = gcdBigInt(totalNum, totalDen);

    if (divisor > 1n) {
      totalNum /= divisor;
      totalDen /= divisor;
    }

    pricedCount += 1;
  }

  if (pricedCount === 0) {
    return { suggestedPrice: 0, pricedCount: 0, skippedCount };
  }

  const rounded = (totalNum * 2n + totalDen) / (2n * totalDen);

  return {
    suggestedPrice: Number(rounded),
    pricedCount,
    skippedCount,
  };
};
