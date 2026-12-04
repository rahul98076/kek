import { hc } from "hono/client";
import type { InferResponseType } from "hono/client";
import { z } from "zod";

import type { AppType } from "../../server/app";

export const api = hc<AppType>("/");

const apiErrorSchema = z.object({
  error: z.string().min(1),
});

export const readApiError = async (
  response: { text: () => Promise<string> },
  fallback = "Request failed"
): Promise<string> => {
  try {
    const raw = await response.text();
    const parsed = apiErrorSchema.safeParse(JSON.parse(raw));

    if (parsed.success) {
      return parsed.data.error;
    }
  } catch {
    // Response body is not JSON; fall through to fallback message.
  }

  return fallback;
};

type StockItemsResponse = InferResponseType<
  (typeof api.api)["stock-items"]["$get"],
  200
>;

type ProductsResponse = InferResponseType<typeof api.api.products.$get, 200>;

type SeasonsResponse = InferResponseType<typeof api.api.seasons.$get, 200>;

export type StockItem = StockItemsResponse["stockItems"][number];

export type ProductWithVariants = ProductsResponse["products"][number];

export type VariantWithComponents = ProductWithVariants["variants"][number];

export type VariantComponent = VariantWithComponents["components"][number];

export type SeasonWithVariants = SeasonsResponse["seasons"][number];

export const menuQueryKeys = {
  stockItems: ["stock-items"] as const,
  products: ["products"] as const,
  seasons: ["seasons"] as const,
};
