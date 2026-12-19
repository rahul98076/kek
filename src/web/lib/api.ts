import { hc } from "hono/client";
import type { InferResponseType } from "hono/client";
import { z } from "zod";

import type { AppType } from "../../server/app";
import { apiFetch } from "./maintenance";

export const api = hc<AppType>("/", { fetch: apiFetch });

const apiErrorSchema = z.object({
  error: z.string().min(1),
  code: z.string().optional(),
});

export interface ApiErrorDetails {
  message: string;
  code: string | null;
}

export const readApiErrorDetails = async (
  response: { text: () => Promise<string> },
  fallback = "Request failed"
): Promise<ApiErrorDetails> => {
  try {
    const raw = await response.text();
    const parsed = apiErrorSchema.safeParse(JSON.parse(raw));

    if (parsed.success) {
      return {
        message: parsed.data.error,
        code: parsed.data.code ?? null,
      };
    }
  } catch {
    // Response body is not JSON; fall through to fallback message.
  }

  return { message: fallback, code: null };
};

export const readApiError = async (
  response: { text: () => Promise<string> },
  fallback = "Request failed"
): Promise<string> => {
  const details = await readApiErrorDetails(response, fallback);

  return details.message;
};

type StockItemsResponse = InferResponseType<
  (typeof api.api)["stock-items"]["$get"],
  200
>;

type ProductsResponse = InferResponseType<typeof api.api.products.$get, 200>;

type SeasonsResponse = InferResponseType<typeof api.api.seasons.$get, 200>;

type CustomersResponse = InferResponseType<typeof api.api.customers.$get, 200>;

type CustomerDetailResponse = InferResponseType<
  (typeof api.api.customers)[":id"]["$get"],
  200
>;

type OrdersResponse = InferResponseType<typeof api.api.orders.$get, 200>;

type OrderDetailResponse = InferResponseType<
  (typeof api.api.orders)[":id"]["$get"],
  200
>;

type StockOnHandResponse = InferResponseType<typeof api.api.stock.$get, 200>;

type StockMovementsResponse = InferResponseType<
  typeof api.api.stock.movements.$get,
  200
>;

type StockItemHistoryResponse = InferResponseType<
  (typeof api.api.stock)[":id"]["history"]["$get"],
  200
>;

type PackAllResponse = InferResponseType<
  (typeof api.api.orders)[":id"]["pack-all"]["$post"],
  200
>;

type DuplicateCheckResponse = InferResponseType<
  (typeof api.api.orders)["duplicate-check"]["$post"],
  200
>;

type PrepResponse = InferResponseType<typeof api.api.prep.$get, 200>;

type PackingResponse = InferResponseType<typeof api.api.packing.$get, 200>;

type ReportsResponse = InferResponseType<typeof api.api.reports.$get, 200>;

type BackupsListResponse = InferResponseType<typeof api.api.backups.$get, 200>;

type BackupStatusResponse = InferResponseType<
  typeof api.api.backups.status.$get,
  200
>;

type BusinessSettingsResponse = InferResponseType<
  typeof api.api.settings.$get,
  200
>;

export type StockItem = StockItemsResponse["stockItems"][number];

export type StockOnHandItem = StockOnHandResponse["items"][number];

export type StockMovementItem = StockMovementsResponse["movements"][number];

export type StockItemHistoryData = StockItemHistoryResponse;

export type StockItemHistoryEntry = StockItemHistoryResponse["entries"][number];

export type NegativeStockWarningItem = PackAllResponse["negativeStock"][number];

export type ProductWithVariants = ProductsResponse["products"][number];

export type VariantWithComponents = ProductWithVariants["variants"][number];

export type VariantComponent = VariantWithComponents["components"][number];

export type SeasonWithVariants = SeasonsResponse["seasons"][number];

export type CustomerListItem = CustomersResponse["customers"][number];

export type CustomerDetailData = CustomerDetailResponse;

export type OrderSummary = OrdersResponse["orders"][number];

export type OrderDetail = OrderDetailResponse["order"];

export type OrderLine = OrderDetail["lines"][number];

export type OrderPayment = OrderDetail["payments"][number];

export type DuplicateCheckMatch = DuplicateCheckResponse["matches"][number];

export type PrepSummaryResponse = PrepResponse;

export type PrepRowData = PrepResponse["rows"][number];

export type PrepContributorData = PrepRowData["overdueContributors"][number];

export type PrepBoxRowData = PrepResponse["boxes"][number];

export type PrepBoxContributorData =
  PrepBoxRowData["overdueContributors"][number];

export type PrepBoxSummaryData = PrepResponse["boxSummary"];

export type PrepPackProductRowData = PrepResponse["packs"][number];

export type PrepPackSizeRowData = PrepPackProductRowData["sizes"][number];

export type PrepPackContributorData =
  PrepPackSizeRowData["contributors"][number];

export type PrepContainerTotalData = PrepResponse["containerTotals"][number];

export type PrepUnlinkedLineData = PrepResponse["unlinkedLines"][number];

export type PackingSummaryResponse = PackingResponse;

export type PackingOrderData = PackingResponse["orders"][number];

export type PackingLineData = PackingOrderData["lines"][number];

export type ReportsSummaryResponse = ReportsResponse;

export type ReportItemRowData = ReportsResponse["byItem"][number];

export type ReportPaymentMethodRowData =
  ReportsResponse["byPaymentMethod"][number];

export type ReportCancelledPaymentOrderData =
  ReportsResponse["cancelledWithPayments"][number];

export type ReportOutstandingOrderData =
  ReportsResponse["outstandingOrders"][number];

export type BackupItem = BackupsListResponse["backups"][number];

export type BackupStatusData = BackupStatusResponse;

export type BusinessSettingsData = BusinessSettingsResponse["settings"];

export const menuQueryKeys = {
  stockItems: ["stock-items"] as const,
  products: ["products"] as const,
  seasons: ["seasons"] as const,
};

export const customerQueryKeys = {
  all: ["customers"] as const,
  list: (search: string) => ["customers", "list", search] as const,
  detail: (id: number) => ["customers", "detail", id] as const,
};

export interface OrderListFilters {
  seasonId: string;
  dueFrom: string;
  dueTo: string;
  status: string;
  paymentStatus: string;
  fulfilment: string;
  egglessOnly: boolean;
  boxesOnly: boolean;
  search: string;
}

export interface StockMovementFilters {
  stockItemId: string;
  reason: string;
  from: string;
  to: string;
  limit: number;
  offset: number;
}

export const stockQueryKeys = {
  all: ["stock"] as const,
  onHand: ["stock", "on-hand"] as const,
  movements: (filters: StockMovementFilters) =>
    ["stock", "movements", filters] as const,
  itemHistory: (stockItemId: number) =>
    ["stock", "item-history", stockItemId] as const,
};

export const orderQueryKeys = {
  all: ["orders"] as const,
  list: (filters: OrderListFilters) => ["orders", "list", filters] as const,
  detail: (id: number) => ["orders", "detail", id] as const,
};

export const prepQueryKeys = {
  all: ["prep"] as const,
  table: (from: string | null, to: string | null) =>
    ["prep", "table", from ?? "default", to ?? "default"] as const,
};

export const packingQueryKeys = {
  all: ["orders", "packing"] as const,
  list: (from: string | null, to: string | null) =>
    ["orders", "packing", from ?? "default", to ?? "default"] as const,
};

export interface ReportFilters {
  seasonId: string;
  dueFrom: string;
  dueTo: string;
}

export const reportQueryKeys = {
  all: ["reports"] as const,
  summary: (filters: ReportFilters) => ["reports", "summary", filters] as const,
};

export const backupQueryKeys = {
  all: ["backups"] as const,
  list: ["backups", "list"] as const,
  status: ["backups", "status"] as const,
};

export const settingsQueryKeys = {
  all: ["settings"] as const,
  business: ["settings", "business"] as const,
};
