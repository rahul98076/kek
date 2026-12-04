import { useCallback, useEffect, useRef, useState } from "react";

import { copyTextToClipboard } from "@/lib/clipboard";
import { MaintenanceError } from "@/lib/maintenance";
import { useBusinessSettings } from "@/lib/use-business-settings";

import { buildWhatsAppSummary, buildWhatsAppUrl } from "../../shared/whatsapp";
import type { WhatsAppOrderInput } from "../../shared/whatsapp";

export interface WhatsAppCopyOrder extends WhatsAppOrderInput {
  id: number;
  customer: {
    phone: string | null;
  };
}

export interface WhatsAppFallbackState {
  orderNo: string;
  text: string;
  whatsappUrl: string | null;
}

export const useWhatsAppCopy = () => {
  const {
    settings: businessSettings,
    isReady: isSettingsReady,
    isError,
    error,
  } = useBusinessSettings();

  const [copiedOrderId, setCopiedOrderId] = useState<number | null>(null);
  const [fallback, setFallback] = useState<WhatsAppFallbackState | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timerRef.current !== null) {
        clearTimeout(timerRef.current);
      }
    },
    []
  );

  let settingsError: string | null = null;

  if (isError && !(error instanceof MaintenanceError)) {
    settingsError =
      error instanceof Error
        ? error.message
        : "Could not load business settings";
  }

  const copyOrder = useCallback(
    async (order: WhatsAppCopyOrder): Promise<void> => {
      if (!isSettingsReady || businessSettings === undefined) {
        return;
      }

      const text = buildWhatsAppSummary(order, businessSettings);
      const whatsappUrl = buildWhatsAppUrl(order.customer.phone, text);
      const ok = await copyTextToClipboard(text);

      if (!ok) {
        setFallback({ orderNo: order.orderNo, text, whatsappUrl });

        return;
      }

      setCopiedOrderId(order.id);

      if (timerRef.current !== null) {
        clearTimeout(timerRef.current);
      }

      timerRef.current = setTimeout(() => {
        setCopiedOrderId(null);
      }, 2000);
    },
    [businessSettings, isSettingsReady]
  );

  const getWhatsAppUrl = useCallback(
    (order: WhatsAppCopyOrder): string | null => {
      if (!isSettingsReady || businessSettings === undefined) {
        return null;
      }

      const text = buildWhatsAppSummary(order, businessSettings);

      return buildWhatsAppUrl(order.customer.phone, text);
    },
    [businessSettings, isSettingsReady]
  );

  return {
    copiedOrderId,
    fallback,
    isSettingsReady,
    settingsError,
    clearFallback: () => {
      setFallback(null);
    },
    copyOrder,
    getWhatsAppUrl,
  };
};
