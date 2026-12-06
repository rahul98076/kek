import type { OrderSummary } from "@/lib/api";
import {
  DELIVERY_PARTNER_LABELS,
  DERIVED_ORDER_STATUS_LABELS,
  FULFILMENT_LABELS,
} from "@/lib/labels";

import {
  formatLineWeightSummary,
  formatQuantity,
  formatRupees,
  formatTime12h,
  formatWeekdayShortDate,
} from "../../../shared/format";
import type { BusinessSettings } from "../../../shared/settings";

const hasText = (value: string | null | undefined): value is string =>
  value !== null && value !== undefined && value.trim().length > 0;

const formatDueLine = (order: OrderSummary): string => {
  const parts = [formatWeekdayShortDate(order.dueOn)];

  if (hasText(order.dueTime)) {
    parts.push(formatTime12h(order.dueTime));
  }

  if (hasText(order.dueSlot)) {
    parts.push(order.dueSlot.trim());
  }

  return parts.join(" · ");
};

interface BalanceBanner {
  label: string;
  value: string;
}

const formatBalanceBanner = (order: OrderSummary): BalanceBanner => {
  if (order.money.isOverpaid) {
    return {
      label: "Paid (Overpaid)",
      value: `Overpaid by ${formatRupees(order.money.overpaidBy)}`,
    };
  }

  if (order.money.balance === 0) {
    return {
      label: "Balance Due",
      value: "PAID IN FULL",
    };
  }

  return {
    label: "Balance Due",
    value: formatRupees(order.money.balance),
  };
};

interface PackingSlipProps {
  order: OrderSummary;
  settings: BusinessSettings;
  showCutLine: boolean;
}

export const PackingSlip = ({
  order,
  settings,
  showCutLine,
}: PackingSlipProps) => {
  const balanceBanner = formatBalanceBanner(order);

  const phoneNumbers = [order.customer.phone, order.customer.altPhone].filter(
    hasText
  );

  return (
    <article className="kek-slip break-inside-avoid bg-white text-black">
      <div className="rounded border-2 border-black p-4 print:rounded-none print:p-3.5">
        <header className="flex items-start justify-between gap-4 border-b-2 border-black pb-2.5">
          <div>
            <div className="text-base font-bold tracking-tight">
              {settings.businessName}
            </div>
            {hasText(settings.businessPhone) ? (
              <div className="font-mono text-xs">{settings.businessPhone}</div>
            ) : null}
          </div>
          <div className="text-right">
            <div className="font-mono text-xl leading-none font-extrabold">
              {order.orderNo}
            </div>
            <div className="mt-1 inline-block rounded border border-black px-1.5 py-0.5 text-[11px] font-semibold uppercase">
              {DERIVED_ORDER_STATUS_LABELS[order.derivedStatus]}
            </div>
          </div>
        </header>

        <section className="grid grid-cols-2 gap-x-4 gap-y-2 border-b border-black py-2.5 text-sm">
          <div>
            <div className="text-[10px] font-semibold tracking-wider uppercase">
              Customer
            </div>
            <div className="font-bold">{order.customer.name}</div>
            {phoneNumbers.length > 0 ? (
              <div className="font-mono text-xs">
                {phoneNumbers.join(" / ")}
              </div>
            ) : null}
          </div>

          <div>
            <div className="text-[10px] font-semibold tracking-wider uppercase">
              Due
            </div>
            <div className="font-bold">{formatDueLine(order)}</div>
            <div className="text-xs font-medium">
              {FULFILMENT_LABELS[order.fulfilment]}
              {order.deliveryPartner === null
                ? ""
                : ` · ${DELIVERY_PARTNER_LABELS[order.deliveryPartner]}`}
            </div>
          </div>

          {order.fulfilment === "delivery" && hasText(order.deliveryAddress) ? (
            <div className="col-span-2 border-t border-black/30 pt-2">
              <div className="text-[10px] font-semibold tracking-wider uppercase">
                Delivery address
              </div>
              <div className="text-xs whitespace-pre-line">
                {order.deliveryAddress}
              </div>
            </div>
          ) : null}
        </section>

        <section className="border-b border-black py-2.5">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="border-b border-black text-left text-[11px] font-bold uppercase">
                <th className="py-1 pr-2">Item</th>
                <th className="w-14 py-1 text-right">Qty</th>
                <th className="w-24 py-1 text-right">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/25">
              {order.lines.map((line) => {
                const isBox =
                  line.isBox || line.isCustomBox || line.components.length > 1;

                const weightSummary = formatLineWeightSummary({
                  quantity: line.quantity,
                  isBox,
                  isCustomBox: line.isCustomBox,
                  components: line.components.map((component) => ({
                    quantityPerUnit: component.quantityPerUnit,
                    unit: component.stockItemUnit,
                    group: component.stockItemGroup,
                  })),
                });

                return (
                  <tr key={line.id}>
                    <td className="py-1.5 pr-2 align-top">
                      <div className="flex flex-wrap items-center gap-1.5 font-semibold">
                        <span>{line.nameSnapshot}</span>
                        {line.isEggless ? (
                          <span className="inline-block rounded border border-black px-1 py-0 text-[10px] font-bold uppercase">
                            Eggless
                          </span>
                        ) : null}
                      </div>

                      {weightSummary === null ? null : (
                        <div className="mt-0.5 text-xs font-medium tabular-nums">
                          Total: {weightSummary}
                        </div>
                      )}

                      {isBox && line.components.length > 0 ? (
                        <ul className="mt-1 space-y-0.5 pl-3 text-xs">
                          {line.components.map((component) => {
                            const showEgglessSuffix =
                              component.stockItemIsEggless &&
                              !component.stockItemName
                                .toLowerCase()
                                .includes("eggless");

                            return (
                              <li key={component.stockItemId}>
                                •{" "}
                                {formatQuantity(
                                  component.quantityPerUnit,
                                  component.stockItemUnit
                                )}{" "}
                                {component.stockItemName}
                                {showEgglessSuffix ? " (Eggless)" : ""}
                              </li>
                            );
                          })}
                        </ul>
                      ) : null}

                      {hasText(line.notes) ? (
                        <div className="mt-1 text-xs italic">
                          Note: {line.notes}
                        </div>
                      ) : null}
                    </td>
                    <td className="py-1.5 text-right align-top font-mono font-bold">
                      {line.quantity}
                    </td>
                    <td className="py-1.5 text-right align-top font-mono">
                      {formatRupees(line.quantity * line.unitPrice)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>

        {hasText(order.specialRequests) || hasText(order.remarks) ? (
          <section className="space-y-1.5 border-b border-black py-2.5 text-xs">
            {hasText(order.specialRequests) ? (
              <div className="rounded border border-black p-2">
                <span className="font-bold uppercase">Special requests: </span>
                <span className="whitespace-pre-line">
                  {order.specialRequests}
                </span>
              </div>
            ) : null}
            {hasText(order.remarks) ? (
              <div>
                <span className="font-bold uppercase">Remarks: </span>
                <span className="whitespace-pre-line">{order.remarks}</span>
              </div>
            ) : null}
          </section>
        ) : null}

        <footer className="flex flex-wrap items-end justify-between gap-4 pt-2.5">
          <div className="space-y-0.5 text-xs">
            {order.money.discount > 0 ? (
              <div>
                Subtotal: {formatRupees(order.money.subtotal)} · Discount: -
                {formatRupees(order.money.discount)}
              </div>
            ) : null}
            {order.deliveryFee !== null && order.deliveryFee > 0 ? (
              <div>
                Delivery: {formatRupees(order.deliveryFee)}{" "}
                {order.deliveryFeeMode === "paid_to_rider"
                  ? "(paid to rider)"
                  : "(on bill)"}
              </div>
            ) : null}
            <div className="font-semibold">
              Total: {formatRupees(order.money.total)} · Paid:{" "}
              {formatRupees(order.money.paid)}
            </div>
          </div>

          <div className="rounded border-2 border-black px-3 py-1.5 text-right">
            <div className="text-[10px] font-bold tracking-wider uppercase">
              {balanceBanner.label}
            </div>
            <div className="font-mono text-lg leading-tight font-extrabold">
              {balanceBanner.value}
            </div>
          </div>
        </footer>
      </div>

      {showCutLine ? (
        <div
          aria-hidden="true"
          className="my-5 flex items-center gap-2 text-[10px] tracking-widest text-black uppercase print:my-4"
        >
          <span className="flex-1 border-t border-dashed border-black" />
          <span>Cut here</span>
          <span className="flex-1 border-t border-dashed border-black" />
        </div>
      ) : null}
    </article>
  );
};
