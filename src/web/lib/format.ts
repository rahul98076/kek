import type { StockUnit } from "../../shared/domain";

const inrFormatter = new Intl.NumberFormat("en-IN", {
  maximumFractionDigits: 0,
});

export const formatRupees = (amount: number): string =>
  `Rs. ${inrFormatter.format(amount)}`;

export const formatQuantity = (quantity: number, unit: StockUnit): string =>
  `${inrFormatter.format(quantity)} ${unit}`;

export const formatComponent = (
  quantity: number,
  unit: StockUnit,
  name: string
): string => `${quantity} ${unit} ${name}`;

export const formatDateRange = (
  startsOn: string | null,
  endsOn: string | null
): string => {
  if (startsOn !== null && endsOn !== null) {
    return `${startsOn} to ${endsOn}`;
  }

  if (startsOn !== null) {
    return `From ${startsOn}`;
  }

  if (endsOn !== null) {
    return `Until ${endsOn}`;
  }

  return "No dates set";
};
