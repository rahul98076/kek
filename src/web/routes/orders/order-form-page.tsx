import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeftIcon, RefreshCwIcon } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type * as React from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";

import { OrderStatusBadge } from "@/components/status-badges";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  api,
  customerQueryKeys,
  menuQueryKeys,
  orderQueryKeys,
  prepQueryKeys,
  readApiError,
  readApiErrorDetails,
  reportQueryKeys,
  stockQueryKeys,
} from "@/lib/api";
import type {
  CustomerListItem,
  DuplicateCheckMatch,
  OrderDetail,
  ProductWithVariants,
  SeasonWithVariants,
  StockItem,
} from "@/lib/api";
import { formatRupees } from "@/lib/format";
import {
  DELIVERY_FEE_MODE_LABELS,
  DELIVERY_PARTNER_LABELS,
  FULFILMENT_LABELS,
} from "@/lib/labels";
import { getCurrentDbGeneration, MaintenanceError } from "@/lib/maintenance";
import { registerUnsavedCheck } from "@/lib/unsaved-changes";
import { ErrorBanner, NativeSelect } from "@/routes/menu/form-controls";

import {
  DELIVERY_FEE_MODES,
  DELIVERY_PARTNERS,
  FULFILMENT_TYPES,
} from "../../../shared/domain";
import type {
  DeliveryFeeMode,
  DeliveryPartner,
  FulfilmentType,
} from "../../../shared/domain";
import { computeOrderMoney, percentToRupees } from "../../../shared/money";
import { todayInKolkata } from "../../../shared/order-logic";
import { pickDefaultSeason } from "../../../shared/season";
import { findPackedLinesToUnpack } from "../../../shared/stock-logic";
import type { PackedLineUnpackNotice } from "../../../shared/stock-logic";
import { CustomerPicker } from "./customer-picker";
import { DuplicateCheckDialog } from "./duplicate-check-dialog";
import { LineItemEditor } from "./line-item-editor";
import { UnpackLinesConfirmDialog } from "./order-action-dialogs";
import {
  OrderDiscountNotesCard,
  OrderPaymentsSection,
  OrderTotalsSidebar,
} from "./order-form-sections";
import {
  buildValidatedOrderPayload,
  generateIdempotencyKey,
  hydrateDraftLinesFromOrder,
  parseOptionalNonNegInt,
} from "./order-form-types";
import type {
  DraftLine,
  DraftNewCustomer,
  DraftPayment,
} from "./order-form-types";
import { RepeatedLinesHint } from "./repeated-lines-hint";

const EMPTY_NEW_CUSTOMER: DraftNewCustomer = {
  name: "",
  phone: "",
  altPhone: "",
  address: "",
  notes: "",
};

const EMPTY_DRAFT_LINES: DraftLine[] = [];

const DIGITS_ONLY_RE = /^[\d\s+\-()]+$/u;
const DUE_SLOT_OPTIONS = ["Morning", "Afternoon", "Evening", "Night"] as const;

const getInitialSeasonId = (
  existingOrder: OrderDetail | null,
  seasons: readonly SeasonWithVariants[],
  dueOn: string
): string => {
  if (existingOrder !== null) {
    return String(existingOrder.seasonId);
  }

  const picked = pickDefaultSeason(seasons, dueOn);

  return picked === null ? "" : String(picked.id);
};

const numberToInputString = (value: number | null | undefined): string =>
  value === null || value === undefined ? "" : String(value);

const collectLivePayments = (
  isEdit: boolean,
  editPayments: readonly { amount: number }[],
  draftPayments: readonly DraftPayment[]
): { amount: number }[] => {
  if (isEdit) {
    return editPayments.map((payment) => ({
      amount: payment.amount,
    }));
  }

  const valid: { amount: number }[] = [];

  for (const payment of draftPayments) {
    if (!payment.confirmed) {
      continue;
    }

    const parsed = Number(payment.amount);

    if (Number.isInteger(parsed) && parsed !== 0) {
      valid.push({ amount: parsed });
    }
  }

  return valid;
};

interface OrderFulfilmentCardProps {
  fulfilment: FulfilmentType;
  deliveryAddress: string;
  deliveryPartner: DeliveryPartner | "";
  deliveryFee: string;
  deliveryFeeMode: DeliveryFeeMode;
  disabled: boolean;
  onChangeFulfilment: (next: FulfilmentType) => void;
  onChangeAddress: (next: string) => void;
  onChangePartner: (next: DeliveryPartner | "") => void;
  onChangeFee: (next: string) => void;
  onChangeFeeMode: (next: DeliveryFeeMode) => void;
}

const OrderFulfilmentCard = ({
  fulfilment,
  deliveryAddress,
  deliveryPartner,
  deliveryFee,
  deliveryFeeMode,
  disabled,
  onChangeFulfilment,
  onChangeAddress,
  onChangePartner,
  onChangeFee,
  onChangeFeeMode,
}: OrderFulfilmentCardProps) => (
  <Card>
    <CardHeader>
      <CardTitle className="text-base">Fulfilment</CardTitle>
    </CardHeader>
    <CardContent className="space-y-4">
      <div className="flex gap-2">
        {FULFILMENT_TYPES.map((type) => (
          <Button
            key={type}
            type="button"
            size="sm"
            disabled={disabled}
            variant={fulfilment === type ? "default" : "outline"}
            onClick={() => {
              onChangeFulfilment(type);
            }}
          >
            {FULFILMENT_LABELS[type]}
          </Button>
        ))}
      </div>

      {fulfilment === "delivery" ? (
        <div className="space-y-3">
          <div className="space-y-1">
            <Label htmlFor="order-delivery-address">Delivery address</Label>
            <Textarea
              id="order-delivery-address"
              rows={2}
              disabled={disabled}
              value={deliveryAddress}
              onChange={(event) => {
                onChangeAddress(event.target.value);
              }}
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="space-y-1">
              <Label htmlFor="order-delivery-partner">Delivery partner</Label>
              <NativeSelect
                id="order-delivery-partner"
                disabled={disabled}
                value={deliveryPartner}
                onChange={(event) => {
                  const found = DELIVERY_PARTNERS.find(
                    (partner) => partner === event.target.value
                  );

                  onChangePartner(found ?? "");
                }}
              >
                <option value="">None</option>
                {DELIVERY_PARTNERS.map((partner) => (
                  <option key={partner} value={partner}>
                    {DELIVERY_PARTNER_LABELS[partner]}
                  </option>
                ))}
              </NativeSelect>
            </div>

            <div className="space-y-1">
              <Label htmlFor="order-delivery-fee">Delivery fee (Rs.)</Label>
              <Input
                id="order-delivery-fee"
                type="number"
                min={0}
                step={1}
                disabled={disabled}
                value={deliveryFee}
                onChange={(event) => {
                  onChangeFee(event.target.value);
                }}
                placeholder="Optional"
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="order-delivery-fee-mode">Fee mode</Label>
              <NativeSelect
                id="order-delivery-fee-mode"
                disabled={disabled}
                value={deliveryFeeMode}
                onChange={(event) => {
                  const found = DELIVERY_FEE_MODES.find(
                    (mode) => mode === event.target.value
                  );

                  if (found !== undefined) {
                    onChangeFeeMode(found);
                  }
                }}
              >
                {DELIVERY_FEE_MODES.map((mode) => (
                  <option key={mode} value={mode}>
                    {DELIVERY_FEE_MODE_LABELS[mode]}
                  </option>
                ))}
              </NativeSelect>
            </div>
          </div>
        </div>
      ) : null}
    </CardContent>
  </Card>
);

interface OrderFormBannersProps {
  isCancelled: boolean;
  isCompleted: boolean;
  conflictDetected: boolean;
  errorMessage: string | null;
  onReloadConflict: () => void;
}

const OrderFormBanners = ({
  isCancelled,
  isCompleted,
  conflictDetected,
  errorMessage,
  onReloadConflict,
}: OrderFormBannersProps) => (
  <>
    {isCancelled ? (
      <div className="rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-sm text-amber-900 dark:border-amber-500/40 dark:bg-amber-950/40 dark:text-amber-200">
        This order is cancelled. Only special requests, remarks, and payments
        can be edited. Restore the order first to change other details.
      </div>
    ) : null}

    {isCompleted ? (
      <div className="rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-sm text-amber-900 dark:border-amber-500/40 dark:bg-amber-950/40 dark:text-amber-200">
        This order is completed. Items, quantities, and box contents are locked,
        while prices, delivery fee, discount, notes, and remarks stay editable.
      </div>
    ) : null}

    {conflictDetected ? (
      <div
        role="alert"
        className="border-destructive/40 bg-destructive/10 text-destructive flex flex-wrap items-center justify-between gap-3 rounded-lg border px-3.5 py-3 text-sm"
      >
        <span>This order was changed on another device.</span>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={onReloadConflict}
        >
          <RefreshCwIcon className="size-3.5" />
          Reload latest version
        </Button>
      </div>
    ) : (
      <ErrorBanner message={errorMessage} />
    )}
  </>
);

interface OrderCustomerScheduleCardProps {
  existingOrderNo: string | null;
  seasons: readonly SeasonWithVariants[];
  customers: readonly CustomerListItem[];
  selectedCustomerId: number | null;
  isCreatingNewCustomer: boolean;
  newCustomer: DraftNewCustomer;
  seasonId: string;
  placedOn: string;
  dueOn: string;
  dueTime: string;
  dueSlot: string;
  initialDueSlot: string;
  disabled: boolean;
  onSelectCustomer: (customer: CustomerListItem | null) => void;
  onToggleNewCustomer: (creating: boolean, initialQuery?: string) => void;
  onChangeNewCustomer: (next: DraftNewCustomer) => void;
  onChangeSeasonId: (value: string) => void;
  onChangePlacedOn: (value: string) => void;
  onChangeDueOn: (value: string) => void;
  onChangeDueTime: (value: string) => void;
  onChangeDueSlot: (value: string) => void;
}

const OrderCustomerScheduleCard = ({
  existingOrderNo,
  seasons,
  customers,
  selectedCustomerId,
  isCreatingNewCustomer,
  newCustomer,
  seasonId,
  placedOn,
  dueOn,
  dueTime,
  dueSlot,
  initialDueSlot,
  disabled,
  onSelectCustomer,
  onToggleNewCustomer,
  onChangeNewCustomer,
  onChangeSeasonId,
  onChangePlacedOn,
  onChangeDueOn,
  onChangeDueTime,
  onChangeDueSlot,
}: OrderCustomerScheduleCardProps) => (
  <Card>
    <CardHeader>
      <CardTitle className="text-base">Customer &amp; season</CardTitle>
    </CardHeader>
    <CardContent className="space-y-4">
      <CustomerPicker
        customers={customers}
        selectedCustomerId={selectedCustomerId}
        isCreatingNew={isCreatingNewCustomer}
        newCustomer={newCustomer}
        disabled={disabled}
        onSelectCustomer={onSelectCustomer}
        onToggleNewCustomer={onToggleNewCustomer}
        onChangeNewCustomer={onChangeNewCustomer}
      />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <Label htmlFor="order-season">Season</Label>
          <NativeSelect
            id="order-season"
            disabled={disabled}
            value={seasonId}
            onChange={(event) => {
              onChangeSeasonId(event.target.value);
            }}
          >
            {seasons.map((season) => (
              <option key={season.id} value={String(season.id)}>
                {season.name} ({season.orderPrefix})
              </option>
            ))}
          </NativeSelect>
          {existingOrderNo === null ? null : (
            <p className="text-muted-foreground text-xs">
              Changing season keeps order number {existingOrderNo}.
            </p>
          )}
        </div>

        <div className="space-y-1">
          <Label htmlFor="order-placed-on">Placed date</Label>
          <Input
            id="order-placed-on"
            type="date"
            disabled={disabled}
            value={placedOn}
            onChange={(event) => {
              onChangePlacedOn(event.target.value);
            }}
            required
          />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="space-y-1">
          <Label htmlFor="order-due-on">Due date</Label>
          <Input
            id="order-due-on"
            type="date"
            disabled={disabled}
            value={dueOn}
            onChange={(event) => {
              onChangeDueOn(event.target.value);
            }}
            required
          />
        </div>

        <div className="space-y-1">
          <Label htmlFor="order-due-time">Due time (optional)</Label>
          <Input
            id="order-due-time"
            type="time"
            disabled={disabled}
            value={dueTime}
            onChange={(event) => {
              onChangeDueTime(event.target.value);
            }}
          />
        </div>

        <div className="space-y-1">
          <Label htmlFor="order-due-slot">Due slot (optional)</Label>
          <NativeSelect
            id="order-due-slot"
            disabled={disabled}
            value={dueSlot}
            onChange={(event) => {
              onChangeDueSlot(event.target.value);
            }}
          >
            <option value="">No slot</option>
            {initialDueSlot.length > 0 &&
            !DUE_SLOT_OPTIONS.some((option) => option === initialDueSlot) ? (
              <option value={initialDueSlot}>{initialDueSlot}</option>
            ) : null}
            {DUE_SLOT_OPTIONS.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </NativeSelect>
        </div>
      </div>
    </CardContent>
  </Card>
);

interface MobileOrderStickyBarProps {
  existingOrderId: number | null;
  liveMoney: ReturnType<typeof computeOrderMoney>;
  isSubmitting: boolean;
  errorMessage: string | null;
}

const MobileOrderStickyBar = ({
  existingOrderId,
  liveMoney,
  isSubmitting,
  errorMessage,
}: MobileOrderStickyBarProps) => {
  let submitLabel = "Save order";

  if (isSubmitting) {
    submitLabel = "Saving...";
  } else if (existingOrderId !== null) {
    submitLabel = "Save changes";
  }

  return (
    <div className="border-border bg-card/95 fixed right-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] left-0 z-30 border-t px-4 py-2.5 shadow-sm backdrop-blur-md md:bottom-0 md:left-56 md:pb-[calc(0.625rem+env(safe-area-inset-bottom))] lg:hidden">
      <div className="mx-auto max-w-5xl space-y-1.5">
        {errorMessage === null ? null : (
          <p className="text-destructive truncate text-xs font-medium">
            {errorMessage}
          </p>
        )}
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0 text-xs tabular-nums">
            <div className="flex items-baseline gap-1.5">
              <span className="text-muted-foreground">Total</span>
              <span className="text-sm font-semibold">
                {formatRupees(liveMoney.total)}
              </span>
            </div>
            <div className="text-muted-foreground">
              {liveMoney.isOverpaid
                ? `Overpaid by ${formatRupees(liveMoney.overpaidBy)}`
                : `Balance ${formatRupees(liveMoney.balance)}`}
            </div>
          </div>

          <Button type="submit" disabled={isSubmitting} className="shrink-0">
            {submitLabel}
          </Button>
        </div>
      </div>
    </div>
  );
};

interface OrderFormContentProps {
  existingOrder: OrderDetail | null;
  prefillCustomerId: number | null;
  seasons: readonly SeasonWithVariants[];
  products: readonly ProductWithVariants[];
  stockItems: readonly StockItem[];
  customers: readonly CustomerListItem[];
  backgroundError: string | null;
  onReloadConflict: () => void;
}

const getInitialDelivery = (
  existingOrder: OrderDetail | null,
  prefillAddress: string | null
) => ({
  fulfilment: existingOrder?.fulfilment ?? ("pickup" as const),
  deliveryAddress: existingOrder?.deliveryAddress ?? prefillAddress ?? "",
  deliveryPartner: existingOrder?.deliveryPartner ?? ("" as const),
  deliveryFee: numberToInputString(existingOrder?.deliveryFee),
  deliveryFeeMode: existingOrder?.deliveryFeeMode ?? ("on_bill" as const),
});

const getInitialFormValues = (
  existingOrder: OrderDetail | null,
  prefillCustomerId: number | null,
  seasons: readonly SeasonWithVariants[],
  products: readonly ProductWithVariants[],
  customers: readonly CustomerListItem[]
) => {
  if (existingOrder === null) {
    const today = todayInKolkata();

    const prefillCustomer =
      prefillCustomerId === null
        ? null
        : (customers.find((item) => item.id === prefillCustomerId) ?? null);

    return {
      dueOn: today,
      placedOn: today,
      seasonId: getInitialSeasonId(null, seasons, today),
      customerId: prefillCustomerId,
      dueTime: "",
      dueSlot: "",
      ...getInitialDelivery(null, prefillCustomer?.address ?? null),
      discount: "",
      specialRequests: "",
      remarks: "",
      lines: EMPTY_DRAFT_LINES,
    };
  }

  return {
    dueOn: existingOrder.dueOn,
    placedOn: existingOrder.placedOn,
    seasonId: String(existingOrder.seasonId),
    customerId: existingOrder.customerId,
    dueTime: existingOrder.dueTime ?? "",
    dueSlot: existingOrder.dueSlot ?? "",
    ...getInitialDelivery(existingOrder, null),
    discount: numberToInputString(existingOrder.discount),
    specialRequests: existingOrder.specialRequests ?? "",
    remarks: existingOrder.remarks ?? "",
    lines: hydrateDraftLinesFromOrder(existingOrder, products),
  };
};

interface UseOrderFormSubmitOptions {
  existingOrder: OrderDetail | null;
  loadedUpdatedAt: number | null;
  idempotencyKey: string | null;
  isCreatingNewCustomer: boolean;
  selectedCustomerId: number | null;
  dueOn: string;
  buildPayload: () => ReturnType<typeof buildValidatedOrderPayload>;
  onConflict: () => void;
  onDuplicateMatches: (matches: DuplicateCheckMatch[]) => void;
  onError: (message: string) => void;
  onCloseDuplicateDialog: () => void;
}

const useOrderFormSubmit = ({
  existingOrder,
  loadedUpdatedAt,
  idempotencyKey,
  isCreatingNewCustomer,
  selectedCustomerId,
  dueOn,
  buildPayload,
  onConflict,
  onDuplicateMatches,
  onError,
  onCloseDuplicateDialog,
}: UseOrderFormSubmitOptions) => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const loadedGeneration = useMemo(() => getCurrentDbGeneration(), []);

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (
        loadedGeneration !== null &&
        getCurrentDbGeneration() !== loadedGeneration
      ) {
        throw new MaintenanceError("generation_mismatch");
      }

      const built = buildPayload();

      if (!built.ok) {
        throw new Error(built.error);
      }

      if (existingOrder === null) {
        const res = await api.api.orders.$post({
          json: {
            ...built.payload,
            idempotencyKey: idempotencyKey ?? undefined,
          },
        });

        if (!res.ok) {
          throw new Error(await readApiError(res, "Could not create order"));
        }

        const data = await res.json();

        return data.order.id;
      }

      const res = await api.api.orders[":id"].$patch({
        param: { id: String(existingOrder.id) },
        json: {
          ...built.payload,
          seasonId: built.payload.seasonId ?? existingOrder.seasonId,
          updatedAt: loadedUpdatedAt ?? existingOrder.updatedAt,
        },
      });

      if (!res.ok) {
        const details = await readApiErrorDetails(
          res,
          "Could not update order"
        );

        if (res.status === 409 && details.code === "conflict") {
          onConflict();
        }

        throw new Error(details.message);
      }

      const data = await res.json();

      return data.order.id;
    },
    onSuccess: async (savedId) => {
      onCloseDuplicateDialog();
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: orderQueryKeys.all }),
        queryClient.invalidateQueries({ queryKey: customerQueryKeys.all }),
        queryClient.invalidateQueries({ queryKey: stockQueryKeys.all }),
        queryClient.invalidateQueries({ queryKey: prepQueryKeys.all }),
        queryClient.invalidateQueries({ queryKey: reportQueryKeys.all }),
      ]);
      void navigate(`/orders/${savedId}`);
    },
    onError: (err) => {
      if (err instanceof MaintenanceError) {
        if (err.code === "generation_mismatch") {
          onCloseDuplicateDialog();
          onError(err.message);
        }

        return;
      }

      onCloseDuplicateDialog();
      onError(err instanceof Error ? err.message : "Could not save order");
    },
  });

  const duplicateCheckMutation = useMutation({
    mutationFn: async (): Promise<DuplicateCheckMatch[]> => {
      const built = buildPayload();

      if (!built.ok) {
        throw new Error(built.error);
      }

      const shouldCheck =
        existingOrder === null ||
        isCreatingNewCustomer ||
        selectedCustomerId !== existingOrder.customerId ||
        dueOn !== existingOrder.dueOn;

      if (!shouldCheck) {
        return [];
      }

      const res = await api.api.orders["duplicate-check"].$post({
        json: {
          customerId: built.payload.customerId,
          customerName: built.payload.newCustomer?.name,
          customerPhone: built.payload.newCustomer?.phone,
          dueOn: built.payload.dueOn,
          placedOn: built.payload.placedOn,
          excludeOrderId: existingOrder?.id,
          lines: built.payload.lines.map((line) => ({
            variantId: line.variantId,
            quantity: line.quantity,
          })),
        },
      });

      if (!res.ok) {
        return [];
      }

      const data = await res.json();

      return data.matches;
    },
    onSuccess: (matches) => {
      if (
        loadedGeneration !== null &&
        getCurrentDbGeneration() !== loadedGeneration
      ) {
        onError(
          "The server restarted or the database was restored. Reload the page to continue."
        );

        return;
      }

      if (matches.length > 0) {
        onDuplicateMatches(matches);

        return;
      }

      saveMutation.mutate();
    },
    onError: (err) => {
      if (err instanceof MaintenanceError) {
        if (err.code === "generation_mismatch") {
          onError(err.message);
        }

        return;
      }

      onError(err instanceof Error ? err.message : "Could not validate order");
    },
  });

  return { saveMutation, duplicateCheckMutation };
};

const hasOrderSpecificDeliveryAddress = (
  existingOrder: OrderDetail | null
): boolean =>
  existingOrder !== null &&
  existingOrder.deliveryAddress !== null &&
  existingOrder.deliveryAddress.trim() !==
    (existingOrder.customer.address ?? "").trim();

const formatFormError = (error: Error | null): string | null =>
  error === null ? null : error.message;

const OrderFormContent = ({
  existingOrder,
  prefillCustomerId,
  seasons,
  products,
  stockItems,
  customers,
  backgroundError,
  onReloadConflict,
}: OrderFormContentProps) => {
  const initial = useMemo(
    () =>
      getInitialFormValues(
        existingOrder,
        prefillCustomerId,
        seasons,
        products,
        customers
      ),
    [existingOrder, prefillCustomerId, seasons, products, customers]
  );

  const isEdit = existingOrder !== null;
  const isCancelled = existingOrder?.status === "cancelled";
  const isCompleted = existingOrder?.status === "completed";
  const lockItems = isCancelled || isCompleted;

  const idempotencyKey = useMemo(
    () => (isEdit ? null : generateIdempotencyKey()),
    [isEdit]
  );

  const [loadedUpdatedAt, setLoadedUpdatedAt] = useState<number | null>(
    existingOrder?.updatedAt ?? null
  );

  const [editPayments, setEditPayments] = useState(
    existingOrder?.payments ?? []
  );

  const [seasonId, setSeasonId] = useState(initial.seasonId);
  const [seasonManuallyPicked, setSeasonManuallyPicked] = useState(isEdit);

  const [selectedCustomerId, setSelectedCustomerId] = useState<number | null>(
    initial.customerId
  );

  const [isCreatingNewCustomer, setIsCreatingNewCustomer] = useState(false);

  const [newCustomer, setNewCustomer] =
    useState<DraftNewCustomer>(EMPTY_NEW_CUSTOMER);

  const [placedOn, setPlacedOn] = useState(initial.placedOn);
  const [dueOn, setDueOn] = useState(initial.dueOn);
  const [dueTime, setDueTime] = useState(initial.dueTime);
  const [dueSlot, setDueSlot] = useState(initial.dueSlot);

  const [fulfilment, setFulfilment] = useState<FulfilmentType>(
    initial.fulfilment
  );

  const [deliveryAddress, setDeliveryAddress] = useState(
    initial.deliveryAddress
  );

  const [deliveryAddressEdited, setDeliveryAddressEdited] = useState(() =>
    hasOrderSpecificDeliveryAddress(existingOrder)
  );

  const [deliveryPartner, setDeliveryPartner] = useState<DeliveryPartner | "">(
    initial.deliveryPartner
  );

  const [deliveryFee, setDeliveryFee] = useState(initial.deliveryFee);

  const [deliveryFeeMode, setDeliveryFeeMode] = useState<DeliveryFeeMode>(
    initial.deliveryFeeMode
  );

  const [discount, setDiscount] = useState(initial.discount);
  const [discountPercent, setDiscountPercent] = useState("");

  const [specialRequests, setSpecialRequests] = useState(
    initial.specialRequests
  );

  const [remarks, setRemarks] = useState(initial.remarks);
  const [lines, setLines] = useState<DraftLine[]>(initial.lines);
  const [draftPayments, setDraftPayments] = useState<DraftPayment[]>([]);

  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [conflictDetected, setConflictDetected] = useState(false);

  const [duplicateMatches, setDuplicateMatches] = useState<
    DuplicateCheckMatch[]
  >([]);

  const [duplicateDialogOpen, setDuplicateDialogOpen] = useState(false);

  const [unpackNotices, setUnpackNotices] = useState<PackedLineUnpackNotice[]>(
    []
  );

  const [unpackDialogOpen, setUnpackDialogOpen] = useState(false);

  const formSnapshot = useMemo(
    () =>
      JSON.stringify({
        seasonId,
        selectedCustomerId,
        isCreatingNewCustomer,
        newCustomer,
        placedOn,
        dueOn,
        dueTime,
        dueSlot,
        fulfilment,
        deliveryAddress,
        deliveryPartner,
        deliveryFee,
        deliveryFeeMode,
        discount,
        discountPercent,
        specialRequests,
        remarks,
        lines,
        draftPayments,
      }),
    [
      seasonId,
      selectedCustomerId,
      isCreatingNewCustomer,
      newCustomer,
      placedOn,
      dueOn,
      dueTime,
      dueSlot,
      fulfilment,
      deliveryAddress,
      deliveryPartner,
      deliveryFee,
      deliveryFeeMode,
      discount,
      discountPercent,
      specialRequests,
      remarks,
      lines,
      draftPayments,
    ]
  );

  const initialSnapshotRef = useRef(formSnapshot);
  const latestSnapshotRef = useRef(formSnapshot);

  useEffect(() => {
    latestSnapshotRef.current = formSnapshot;
  }, [formSnapshot]);

  useEffect(
    () =>
      registerUnsavedCheck(
        () => latestSnapshotRef.current !== initialSnapshotRef.current
      ),
    []
  );

  const seasonVariantIds = useMemo(() => {
    const selected = seasons.find((season) => String(season.id) === seasonId);

    return selected === undefined
      ? new Set<number>()
      : new Set(selected.variantIds);
  }, [seasons, seasonId]);

  const livePaymentsForTotals = useMemo(
    () => collectLivePayments(isEdit, editPayments, draftPayments),
    [isEdit, editPayments, draftPayments]
  );

  const parsedDeliveryFee = parseOptionalNonNegInt(deliveryFee);

  const liveMoney = useMemo(
    () =>
      computeOrderMoney({
        lines,
        discount: parseOptionalNonNegInt(discount),
        deliveryFee: fulfilment === "delivery" ? parsedDeliveryFee : null,
        deliveryFeeMode: fulfilment === "delivery" ? deliveryFeeMode : null,
        payments: livePaymentsForTotals,
      }),
    [
      lines,
      discount,
      fulfilment,
      parsedDeliveryFee,
      deliveryFeeMode,
      livePaymentsForTotals,
    ]
  );

  const buildPayload = () =>
    buildValidatedOrderPayload({
      isEdit,
      seasonId,
      selectedCustomerId,
      isCreatingNewCustomer,
      newCustomer,
      placedOn,
      dueOn,
      dueTime,
      dueSlot,
      fulfilment,
      deliveryAddress,
      deliveryPartner,
      deliveryFee,
      deliveryFeeMode,
      discount,
      specialRequests,
      remarks,
      lines,
      draftPayments,
      subtotal: liveMoney.subtotal,
    });

  const { saveMutation, duplicateCheckMutation } = useOrderFormSubmit({
    existingOrder,
    loadedUpdatedAt,
    idempotencyKey,
    isCreatingNewCustomer,
    selectedCustomerId,
    dueOn,
    buildPayload,
    onConflict: () => {
      setConflictDetected(true);
    },
    onDuplicateMatches: (matches) => {
      setDuplicateMatches(matches);
      setDuplicateDialogOpen(true);
    },
    onError: setErrorMessage,
    onCloseDuplicateDialog: () => {
      setDuplicateDialogOpen(false);
    },
  });

  const handleDueOnChange = (nextDueOn: string) => {
    setDueOn(nextDueOn);

    if (!isEdit && !seasonManuallyPicked && nextDueOn.length > 0) {
      const picked = pickDefaultSeason(seasons, nextDueOn);

      if (picked !== null) {
        setSeasonId(String(picked.id));
      }
    }
  };

  const handleApplyPercentDiscount = () => {
    const trimmed = discountPercent.trim();

    if (trimmed.length === 0 || trimmed.startsWith("-")) {
      return;
    }

    const rupees = percentToRupees(liveMoney.subtotal, trimmed);
    setDiscount(rupees > 0 ? String(rupees) : "");
    setDiscountPercent("");
  };

  const handleSelectCustomer = (customer: CustomerListItem | null) => {
    setSelectedCustomerId(customer?.id ?? null);

    if (customer !== null) {
      setDeliveryAddress(customer.address ?? "");
      setDeliveryAddressEdited(false);
    } else if (!deliveryAddressEdited) {
      setDeliveryAddress("");
    }
  };

  const handleToggleNewCustomer = (
    creating: boolean,
    initialQuery?: string
  ) => {
    setIsCreatingNewCustomer(creating);

    if (!creating) {
      if (!deliveryAddressEdited) {
        setDeliveryAddress("");
      }

      return;
    }

    setSelectedCustomerId(null);

    if (!deliveryAddressEdited) {
      setDeliveryAddress("");
    }

    if (initialQuery !== undefined && initialQuery.length > 0) {
      const hasDigitsOnly = DIGITS_ONLY_RE.test(initialQuery);
      setNewCustomer({
        ...EMPTY_NEW_CUSTOMER,
        name: hasDigitsOnly ? "" : initialQuery,
        phone: hasDigitsOnly ? initialQuery : "",
      });
    }
  };

  const handleSubmit = (event: React.SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage(null);
    setConflictDetected(false);

    if (!isEdit) {
      const unconfirmed = draftPayments.find((payment) => !payment.confirmed);

      if (unconfirmed !== undefined) {
        setErrorMessage("Press OK on the advance payment, or remove it");

        const rowEl = document.querySelector(
          `#draft-payment-${unconfirmed.key}`
        );

        rowEl?.scrollIntoView({ behavior: "smooth", block: "center" });

        const amountInput = document.querySelector(
          `#${unconfirmed.key}-amount`
        );

        if (amountInput instanceof HTMLElement) {
          amountInput.focus();
        }

        return;
      }
    }

    const built = buildPayload();

    if (!built.ok) {
      setErrorMessage(built.error);
      window.scrollTo({ top: 0, behavior: "smooth" });

      return;
    }

    if (existingOrder !== null && existingOrder.status === "open") {
      const notices = findPackedLinesToUnpack(
        existingOrder.lines,
        built.payload.lines
      );

      if (notices.length > 0) {
        setUnpackNotices(notices);
        setUnpackDialogOpen(true);

        return;
      }
    }

    duplicateCheckMutation.mutate();
  };

  const isSubmitting =
    duplicateCheckMutation.isPending || saveMutation.isPending;

  const effectiveErrorMessage = errorMessage ?? backgroundError;

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      className="space-y-6 pb-20 lg:pb-0"
    >
      <div className="space-y-1">
        <Link
          to={
            existingOrder === null ? "/orders" : `/orders/${existingOrder.id}`
          }
          className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1 text-sm"
        >
          <ArrowLeftIcon className="size-3.5" />
          {existingOrder === null ? "Orders" : existingOrder.orderNo}
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-semibold tracking-tight">
            {existingOrder === null
              ? "New order"
              : `Edit ${existingOrder.orderNo}`}
          </h1>
          {existingOrder === null ? null : (
            <OrderStatusBadge status={existingOrder.derivedStatus} />
          )}
        </div>
      </div>

      <OrderFormBanners
        isCancelled={isCancelled}
        isCompleted={isCompleted}
        conflictDetected={conflictDetected}
        errorMessage={effectiveErrorMessage}
        onReloadConflict={onReloadConflict}
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <OrderCustomerScheduleCard
            existingOrderNo={existingOrder?.orderNo ?? null}
            seasons={seasons}
            customers={customers}
            selectedCustomerId={selectedCustomerId}
            isCreatingNewCustomer={isCreatingNewCustomer}
            newCustomer={newCustomer}
            seasonId={seasonId}
            placedOn={placedOn}
            dueOn={dueOn}
            dueTime={dueTime}
            dueSlot={dueSlot}
            initialDueSlot={initial.dueSlot}
            disabled={isCancelled}
            onSelectCustomer={handleSelectCustomer}
            onToggleNewCustomer={handleToggleNewCustomer}
            onChangeNewCustomer={(next) => {
              setNewCustomer(next);

              if (!deliveryAddressEdited) {
                setDeliveryAddress(next.address);
              }
            }}
            onChangeSeasonId={(value) => {
              setSeasonId(value);
              setSeasonManuallyPicked(true);
            }}
            onChangePlacedOn={setPlacedOn}
            onChangeDueOn={handleDueOnChange}
            onChangeDueTime={setDueTime}
            onChangeDueSlot={setDueSlot}
          />

          <OrderFulfilmentCard
            fulfilment={fulfilment}
            deliveryAddress={deliveryAddress}
            deliveryPartner={deliveryPartner}
            deliveryFee={deliveryFee}
            deliveryFeeMode={deliveryFeeMode}
            disabled={isCancelled}
            onChangeFulfilment={(nextFulfilment) => {
              setFulfilment(nextFulfilment);

              if (
                nextFulfilment === "delivery" &&
                !deliveryAddressEdited &&
                deliveryAddress.trim().length === 0
              ) {
                const customerAddress = isCreatingNewCustomer
                  ? newCustomer.address
                  : (customers.find((item) => item.id === selectedCustomerId)
                      ?.address ?? "");

                if (customerAddress.trim().length > 0) {
                  setDeliveryAddress(customerAddress);
                }
              }
            }}
            onChangeAddress={(next) => {
              setDeliveryAddress(next);
              setDeliveryAddressEdited(next.trim().length > 0);
            }}
            onChangePartner={setDeliveryPartner}
            onChangeFee={setDeliveryFee}
            onChangeFeeMode={setDeliveryFeeMode}
          />

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Items</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <RepeatedLinesHint lines={lines} />
              <LineItemEditor
                lines={lines}
                products={products}
                stockItems={stockItems}
                hasSelectedSeason={seasonId.length > 0}
                seasonVariantIds={seasonVariantIds}
                lockItems={lockItems}
                lockPrices={isCancelled}
                lockNotes={false}
                onChangeLines={setLines}
              />
            </CardContent>
          </Card>

          <OrderDiscountNotesCard
            discount={discount}
            discountPercent={discountPercent}
            specialRequests={specialRequests}
            remarks={remarks}
            lockDiscount={isCancelled}
            onChangeDiscount={setDiscount}
            onChangeDiscountPercent={setDiscountPercent}
            onApplyPercentDiscount={handleApplyPercentDiscount}
            onChangeSpecialRequests={setSpecialRequests}
            onChangeRemarks={setRemarks}
          />

          <OrderPaymentsSection
            existingOrder={existingOrder}
            loadedUpdatedAt={loadedUpdatedAt}
            editPayments={editPayments}
            draftPayments={draftPayments}
            liveBalance={liveMoney.balance}
            onChangeDraftPayments={setDraftPayments}
            onOrderPaymentsUpdated={(updatedOrder) => {
              setEditPayments(updatedOrder.payments);
              setLoadedUpdatedAt(updatedOrder.updatedAt);
            }}
            onConflict={() => {
              setConflictDetected(true);
            }}
          />
        </div>

        <div className="lg:col-span-1">
          <OrderTotalsSidebar
            existingOrderId={existingOrder?.id ?? null}
            liveMoney={liveMoney}
            fulfilment={fulfilment}
            deliveryFeeRaw={deliveryFee}
            deliveryFeeMode={deliveryFeeMode}
            parsedDeliveryFee={parsedDeliveryFee}
            isSubmitting={isSubmitting}
          />
        </div>
      </div>

      <MobileOrderStickyBar
        existingOrderId={existingOrder?.id ?? null}
        liveMoney={liveMoney}
        isSubmitting={isSubmitting}
        errorMessage={effectiveErrorMessage}
      />

      <DuplicateCheckDialog
        open={duplicateDialogOpen}
        matches={duplicateMatches}
        isSaving={saveMutation.isPending}
        onGoBack={() => {
          setDuplicateDialogOpen(false);
        }}
        onSaveAnyway={() => {
          saveMutation.mutate();
        }}
      />

      <UnpackLinesConfirmDialog
        open={unpackDialogOpen}
        onOpenChange={setUnpackDialogOpen}
        notices={unpackNotices}
        isSaving={isSubmitting}
        onConfirm={() => {
          setUnpackDialogOpen(false);
          duplicateCheckMutation.mutate();
        }}
      />
    </form>
  );
};

const useOrderFormData = (isEditRoute: boolean, orderId: number | null) => {
  const seasonsQuery = useQuery({
    queryKey: menuQueryKeys.seasons,
    queryFn: async () => {
      const res = await api.api.seasons.$get();

      if (!res.ok) {
        throw new Error(await readApiError(res, "Could not load seasons"));
      }

      return await res.json();
    },
    select: (data) => data.seasons,
  });

  const productsQuery = useQuery({
    queryKey: menuQueryKeys.products,
    queryFn: async () => {
      const res = await api.api.products.$get();

      if (!res.ok) {
        throw new Error(await readApiError(res, "Could not load menu"));
      }

      return await res.json();
    },
    select: (data) => data.products,
  });

  const stockItemsQuery = useQuery({
    queryKey: menuQueryKeys.stockItems,
    queryFn: async () => {
      const res = await api.api["stock-items"].$get();

      if (!res.ok) {
        throw new Error(await readApiError(res, "Could not load stock items"));
      }

      return await res.json();
    },
    select: (data) => data.stockItems,
  });

  const customersQuery = useQuery({
    queryKey: customerQueryKeys.list(""),
    queryFn: async () => {
      const res = await api.api.customers.$get({ query: {} });

      if (!res.ok) {
        throw new Error(await readApiError(res, "Could not load customers"));
      }

      const data = await res.json();

      return data.customers;
    },
  });

  const orderQuery = useQuery({
    queryKey: orderQueryKeys.detail(orderId ?? 0),
    enabled: isEditRoute && orderId !== null && orderId > 0,
    queryFn: async () => {
      const res = await api.api.orders[":id"].$get({
        param: { id: String(orderId) },
      });

      if (!res.ok) {
        throw new Error(await readApiError(res, "Could not load order"));
      }

      const data = await res.json();

      return data.order;
    },
  });

  const loadedChecks = [
    seasonsQuery.data !== undefined,
    productsQuery.data !== undefined,
    stockItemsQuery.data !== undefined,
    customersQuery.data !== undefined,
    !isEditRoute || orderQuery.data !== undefined,
  ];

  const isLoading =
    seasonsQuery.isLoading ||
    productsQuery.isLoading ||
    stockItemsQuery.isLoading ||
    customersQuery.isLoading ||
    (isEditRoute && orderQuery.isLoading);

  const error =
    seasonsQuery.error ??
    productsQuery.error ??
    stockItemsQuery.error ??
    customersQuery.error ??
    orderQuery.error;

  return {
    isLoading,
    hasLoadedData: loadedChecks.every(Boolean),
    error,
    seasons: seasonsQuery.data ?? [],
    products: productsQuery.data ?? [],
    stockItems: stockItemsQuery.data ?? [],
    customers: customersQuery.data ?? [],
    existingOrder: isEditRoute ? (orderQuery.data ?? null) : null,
    refetchOrder: orderQuery.refetch,
  };
};

const parsePositiveParam = (raw: string | null | undefined): number | null => {
  if (raw === null || raw === undefined) {
    return null;
  }

  const parsed = Number(raw);

  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
};

export const OrderFormPage = () => {
  const params = useParams();
  const [searchParams] = useSearchParams();
  const [reloadVersion, setReloadVersion] = useState(0);

  const isEditRoute = params.id !== undefined;
  const orderId = parsePositiveParam(params.id);
  const prefillCustomerId = parsePositiveParam(searchParams.get("customerId"));

  const formData = useOrderFormData(isEditRoute, orderId);

  if (isEditRoute && orderId === null) {
    return <ErrorBanner message="Invalid order ID" />;
  }

  if (formData.isLoading && !formData.hasLoadedData) {
    return <p className="text-muted-foreground text-sm">Loading form...</p>;
  }

  const errorText = formatFormError(formData.error);

  if (!formData.hasLoadedData && errorText !== null) {
    return <ErrorBanner message={errorText} />;
  }

  if (isEditRoute && formData.existingOrder === null) {
    return <ErrorBanner message="Order not found" />;
  }

  const formKey =
    formData.existingOrder === null
      ? `new-${prefillCustomerId ?? "none"}`
      : `edit-${formData.existingOrder.id}-${reloadVersion}`;

  const handleReloadConflict = async () => {
    const result = await formData.refetchOrder();

    if (result.isSuccess && result.data !== undefined) {
      setReloadVersion((version) => version + 1);
    }
  };

  return (
    <OrderFormContent
      key={formKey}
      existingOrder={formData.existingOrder}
      prefillCustomerId={prefillCustomerId}
      seasons={formData.seasons}
      products={formData.products}
      stockItems={formData.stockItems}
      customers={formData.customers}
      backgroundError={errorText}
      onReloadConflict={() => {
        void handleReloadConflict();
      }}
    />
  );
};
