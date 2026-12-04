import { Badge } from "@/components/ui/badge";
import {
  DERIVED_ORDER_STATUS_LABELS,
  PAYMENT_STATUS_LABELS,
} from "@/lib/labels";

import type { DerivedOrderStatus, PaymentStatus } from "../../shared/domain";

const ORDER_STATUS_CLASS: Record<DerivedOrderStatus, string> = {
  confirmed: "bg-blue-100 text-blue-800 border-blue-200",
  packed: "bg-amber-100 text-amber-800 border-amber-200",
  completed: "bg-emerald-100 text-emerald-800 border-emerald-200",
  cancelled: "bg-muted text-muted-foreground border-border line-through",
};

const PAYMENT_STATUS_CLASS: Record<PaymentStatus, string> = {
  unpaid: "bg-red-100 text-red-800 border-red-200",
  partial: "bg-amber-100 text-amber-800 border-amber-200",
  paid: "bg-emerald-100 text-emerald-800 border-emerald-200",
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
    className="border-emerald-300 bg-emerald-50 text-emerald-800"
  >
    Eggless
  </Badge>
);
