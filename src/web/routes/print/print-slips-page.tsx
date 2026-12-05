import { useQuery } from "@tanstack/react-query";
import { ArrowLeftIcon, PrinterIcon } from "lucide-react";
import { useEffect, useMemo, useRef } from "react";
import { Link, useSearchParams } from "react-router";

import { Button } from "@/components/ui/button";
import { api, orderQueryKeys, readApiError } from "@/lib/api";
import type { OrderSummary } from "@/lib/api";
import { useBusinessSettings } from "@/lib/use-business-settings";
import { ErrorBanner } from "@/routes/menu/form-controls";

import { formatWeekdayShortDate } from "../../../shared/format";
import { isoDateSchema } from "../../../shared/menu";
import { PackingSlip } from "./packing-slip";

const POSITIVE_INT_RE = /^[1-9]\d*$/u;

const DUE_SLOT_RANK = new Map<string, number>([
  ["morning", 1],
  ["afternoon", 2],
  ["evening", 3],
  ["night", 4],
]);

const compareSlipOrder = (left: OrderSummary, right: OrderSummary): number => {
  if (left.dueOn !== right.dueOn) {
    return left.dueOn.localeCompare(right.dueOn);
  }

  const leftTime = left.dueTime ?? "99:99";
  const rightTime = right.dueTime ?? "99:99";

  if (leftTime !== rightTime) {
    return leftTime.localeCompare(rightTime);
  }

  const leftSlot = left.dueSlot?.trim().toLowerCase() ?? "";
  const rightSlot = right.dueSlot?.trim().toLowerCase() ?? "";

  const leftRank =
    leftSlot.length === 0 ? 9 : (DUE_SLOT_RANK.get(leftSlot) ?? 5);

  const rightRank =
    rightSlot.length === 0 ? 9 : (DUE_SLOT_RANK.get(rightSlot) ?? 5);

  if (leftRank !== rightRank) {
    return leftRank - rightRank;
  }

  return left.orderNo.localeCompare(right.orderNo);
};

type SlipQueryTarget =
  | { kind: "ids"; ids: number[]; idsParam: string }
  | {
      kind: "date";
      date: string;
      includePacked: boolean;
      includeCompleted: boolean;
    }
  | { kind: "invalid"; error: string };

const parseBooleanParam = (
  raw: string | null,
  defaultValue: boolean
): boolean => {
  if (raw === null) {
    return defaultValue;
  }

  return raw === "1" || raw === "true";
};

const parseSlipTarget = (searchParams: URLSearchParams): SlipQueryTarget => {
  const idsRaw = searchParams.get("ids")?.trim() ?? "";

  if (idsRaw.length > 0) {
    const parts = idsRaw
      .split(",")
      .map((item) => item.trim())
      .filter((item) => item.length > 0);

    const ids: number[] = [];

    for (const part of parts) {
      if (!POSITIVE_INT_RE.test(part)) {
        return { kind: "invalid", error: "Invalid order IDs in URL" };
      }

      ids.push(Number(part));
    }

    if (ids.length === 0) {
      return { kind: "invalid", error: "No order IDs provided" };
    }

    return { kind: "ids", ids, idsParam: ids.join(",") };
  }

  const dateRaw = searchParams.get("date")?.trim() ?? "";

  if (dateRaw.length > 0) {
    if (!isoDateSchema.safeParse(dateRaw).success) {
      return { kind: "invalid", error: "Invalid date (expected YYYY-MM-DD)" };
    }

    return {
      kind: "date",
      date: dateRaw,
      includePacked: parseBooleanParam(searchParams.get("includePacked"), true),
      includeCompleted: parseBooleanParam(
        searchParams.get("includeCompleted"),
        false
      ),
    };
  }

  return {
    kind: "invalid",
    error:
      "Provide either order IDs (?ids=1,2) or a due date (?date=YYYY-MM-DD)",
  };
};

const buildSlipQueryKeyPart = (target: SlipQueryTarget): string => {
  if (target.kind === "ids") {
    return target.idsParam;
  }

  if (target.kind === "date") {
    return target.date;
  }

  return "invalid";
};

interface SlipApiQuery {
  ids?: string;
  dueFrom?: string;
  dueTo?: string;
}

const buildSlipApiQuery = (target: SlipQueryTarget): SlipApiQuery => {
  if (target.kind === "ids") {
    return { ids: target.idsParam };
  }

  if (target.kind === "date") {
    return { dueFrom: target.date, dueTo: target.date };
  }

  return {};
};

const getSlipFetchError = (
  ordersIsError: boolean,
  ordersError: Error | null,
  settingsIsError: boolean,
  settingsError: Error | null
): string | null => {
  if (ordersIsError) {
    return ordersError?.message ?? "Could not load orders";
  }

  if (settingsIsError) {
    return settingsError?.message ?? "Could not load business settings";
  }

  return null;
};

export const PrintSlipsPage = () => {
  const [searchParams] = useSearchParams();
  const hasTriggeredPrintRef = useRef(false);

  const target = useMemo(() => parseSlipTarget(searchParams), [searchParams]);
  const settingsQuery = useBusinessSettings();

  const ordersQuery = useQuery({
    queryKey: [
      ...orderQueryKeys.all,
      "print-slips",
      buildSlipQueryKeyPart(target),
    ],
    enabled: target.kind !== "invalid",
    staleTime: 0,
    refetchOnMount: "always",
    queryFn: async () => {
      const response = await api.api.orders.$get({
        query: buildSlipApiQuery(target),
      });

      if (!response.ok) {
        throw new Error(
          await readApiError(response, "Could not load orders for printing")
        );
      }

      const data = await response.json();

      return data.orders;
    },
  });

  const slips = useMemo(() => {
    const raw = ordersQuery.data ?? [];

    if (target.kind === "ids") {
      const orderIndex = new Map(target.ids.map((id, idx) => [id, idx]));

      return [...raw].toSorted(
        (left, right) =>
          (orderIndex.get(left.id) ?? 0) - (orderIndex.get(right.id) ?? 0)
      );
    }

    if (target.kind === "date") {
      return raw
        .filter((order) => {
          if (order.status === "cancelled") {
            return false;
          }

          if (!target.includePacked && order.derivedStatus === "packed") {
            return false;
          }

          if (!target.includeCompleted && order.derivedStatus === "completed") {
            return false;
          }

          return true;
        })
        .toSorted(compareSlipOrder);
    }

    return [];
  }, [ordersQuery.data, target]);

  const isLoading =
    target.kind !== "invalid" &&
    (ordersQuery.isPending ||
      ordersQuery.fetchStatus !== "idle" ||
      settingsQuery.isPending ||
      settingsQuery.fetchStatus !== "idle");

  const isReady =
    target.kind !== "invalid" &&
    ordersQuery.isSuccess &&
    ordersQuery.fetchStatus === "idle" &&
    settingsQuery.isReady &&
    settingsQuery.settings !== undefined &&
    slips.length > 0;

  useEffect(() => {
    if (!isReady || hasTriggeredPrintRef.current) {
      return () => {
        // Nothing to cancel while waiting for slips to load.
      };
    }

    const frameId = requestAnimationFrame(() => {
      if (hasTriggeredPrintRef.current) {
        return;
      }

      hasTriggeredPrintRef.current = true;
      window.print();
    });

    return () => {
      cancelAnimationFrame(frameId);
    };
  }, [isReady]);

  const subtitle =
    target.kind === "date"
      ? `Packing slips for ${formatWeekdayShortDate(target.date)} (${slips.length})`
      : `Packing slips (${slips.length})`;

  const loadedSettings = settingsQuery.settings;

  const fetchError = getSlipFetchError(
    ordersQuery.isError,
    ordersQuery.error,
    settingsQuery.isError,
    settingsQuery.error
  );

  return (
    <div className="bg-background text-foreground min-h-screen print:bg-white print:text-black">
      <div className="border-border bg-card/90 sticky top-0 z-10 border-b px-4 py-3 backdrop-blur-md print:hidden">
        <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-3">
            <Button asChild variant="outline" size="sm">
              <Link to="/orders">
                <ArrowLeftIcon className="size-4" />
                Back to orders
              </Link>
            </Button>
            <span className="text-sm font-medium">{subtitle}</span>
          </div>

          <Button
            type="button"
            size="sm"
            disabled={!isReady}
            onClick={() => {
              window.print();
            }}
          >
            <PrinterIcon className="size-4" />
            Print
          </Button>
        </div>
      </div>

      <main className="mx-auto max-w-3xl p-4 sm:p-6 print:max-w-none print:p-0">
        {target.kind === "invalid" ? (
          <ErrorBanner message={target.error} />
        ) : null}

        {fetchError === null ? null : <ErrorBanner message={fetchError} />}

        {isLoading ? (
          <p className="text-muted-foreground py-8 text-center text-sm">
            Loading packing slips…
          </p>
        ) : null}

        {target.kind !== "invalid" &&
        !isLoading &&
        fetchError === null &&
        slips.length === 0 ? (
          <p className="text-muted-foreground py-8 text-center text-sm">
            No matching orders to print.
          </p>
        ) : null}

        {isReady && loadedSettings !== undefined
          ? slips.map((order, index) => (
              <PackingSlip
                key={order.id}
                order={order}
                settings={loadedSettings}
                showCutLine={index < slips.length - 1}
              />
            ))
          : null}
      </main>
    </div>
  );
};
