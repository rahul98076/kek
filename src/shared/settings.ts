import { z } from "zod";

export const BUSINESS_SETTING_KEYS = {
  businessName: "business_name",
  businessPhone: "business_phone",
  paymentDetails: "payment_details",
  whatsappHeader: "whatsapp_header",
  whatsappFooter: "whatsapp_footer",
} as const;

export const DEFAULT_BUSINESS_SETTINGS = {
  businessName: "Penny's Cakes",
  businessPhone: "",
  paymentDetails: "",
  whatsappHeader: "",
  whatsappFooter: "Thank you!",
} as const;

export const businessSettingsSchema = z.object({
  businessName: z
    .string()
    .trim()
    .min(1, "Business name is required")
    .max(120, "Business name must be 120 characters or fewer"),
  businessPhone: z
    .string()
    .trim()
    .max(40, "Business phone must be 40 characters or fewer"),
  paymentDetails: z
    .string()
    .trim()
    .max(200, "Payment details must be 200 characters or fewer"),
  whatsappHeader: z
    .string()
    .trim()
    .max(200, "WhatsApp header must be 200 characters or fewer"),
  whatsappFooter: z
    .string()
    .trim()
    .max(200, "WhatsApp footer must be 200 characters or fewer"),
});

export type BusinessSettings = z.output<typeof businessSettingsSchema>;

const sliceCodeUnitsSafely = (value: string, maxLength: number): string => {
  if (value.length <= maxLength) {
    return value;
  }

  let result = "";

  for (const char of value) {
    if (result.length + char.length > maxLength) {
      break;
    }

    result += char;
  }

  return result;
};

const sanitizeField = (
  value: string | undefined,
  fallback: string,
  maxLength: number
): string => {
  const trimmed = (value ?? fallback).trim();

  return sliceCodeUnitsSafely(trimmed, maxLength);
};

export const resolveBusinessSettings = (
  rows: readonly { key: string; value: string }[]
): BusinessSettings => {
  const map = new Map(rows.map((row) => [row.key, row.value]));

  const rawName = sanitizeField(
    map.get(BUSINESS_SETTING_KEYS.businessName),
    DEFAULT_BUSINESS_SETTINGS.businessName,
    120
  );

  const candidate = {
    businessName:
      rawName.length > 0 ? rawName : DEFAULT_BUSINESS_SETTINGS.businessName,
    businessPhone: sanitizeField(
      map.get(BUSINESS_SETTING_KEYS.businessPhone),
      DEFAULT_BUSINESS_SETTINGS.businessPhone,
      40
    ),
    paymentDetails: sanitizeField(
      map.get(BUSINESS_SETTING_KEYS.paymentDetails),
      DEFAULT_BUSINESS_SETTINGS.paymentDetails,
      200
    ),
    whatsappHeader: sanitizeField(
      map.get(BUSINESS_SETTING_KEYS.whatsappHeader),
      DEFAULT_BUSINESS_SETTINGS.whatsappHeader,
      200
    ),
    whatsappFooter: sanitizeField(
      map.get(BUSINESS_SETTING_KEYS.whatsappFooter),
      DEFAULT_BUSINESS_SETTINGS.whatsappFooter,
      200
    ),
  };

  return businessSettingsSchema.parse(candidate);
};
