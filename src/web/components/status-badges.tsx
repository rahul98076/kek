import { Badge } from "@/components/ui/badge";
import {
  DERIVED_ORDER_STATUS_LABELS,
  PAYMENT_STATUS_LABELS,
} from "@/lib/labels";

import type { DerivedOrderStatus, PaymentStatus } from "../../shared/domain";

const ORDER_STATUS_CLASS: Record<DerivedOrderStatus, string> = {
  confirmed:
    "border-blue-200 bg-blue-50 text-blue-800 dark:border-blue-800/60 dark:bg-blue-950/60 dark:text-blue-200",
  packed:
    "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/60 dark:text-amber-200",
  completed:
    "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800/60 dark:bg-emerald-950/60 dark:text-emerald-200",
  cancelled: "bg-muted text-muted-foreground border-border line-through",
};

const PAYMENT_STATUS_CLASS: Record<PaymentStatus, string> = {
  unpaid:
    "border-red-200 bg-red-50 text-red-800 dark:border-red-800/60 dark:bg-red-950/60 dark:text-red-200",
  partial:
    "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/60 dark:text-amber-200",
  paid: "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800/60 dark:bg-emerald-950/60 dark:text-emerald-200",
};

export const OrderStatusBadge = ({
  status,
}: {
  status: DerivedOrderStatus;
}) => (
  <Badge variant="outline" className={ORDER_STATUS_CLASS[status]}>
    {DERIVED_ORDER_STATUS_LABELS[status]}
  </Badge>
);

export const PaymentStatusBadge = ({
  status,
  isOverpaid = false,
}: {
  status: PaymentStatus;
  isOverpaid?: boolean;
}) => (
  <Badge variant="outline" className={PAYMENT_STATUS_CLASS[status]}>
    {isOverpaid ? "Paid (Overpaid)" : PAYMENT_STATUS_LABELS[status]}
  </Badge>
);

export const EgglessBadge = () => (
  <Badge
    variant="outline"
    className="border-emerald-300/80 bg-emerald-50 text-emerald-800 dark:border-emerald-800/60 dark:bg-emerald-950/60 dark:text-emerald-200"
  >
    Eggless
  </Badge>
);
