import { inArray } from "drizzle-orm";
import { Hono } from "hono";

import {
  BUSINESS_SETTING_KEYS,
  businessSettingsSchema,
  resolveBusinessSettings,
} from "../../shared/settings";
import type { BusinessSettings } from "../../shared/settings";
import type { Db } from "../db/client";
import { settings } from "../db/schema";
import { jsonValidator } from "../lib/http";

const ALL_BUSINESS_KEYS = Object.values(BUSINESS_SETTING_KEYS);

const loadBusinessSettings = (db: Pick<Db, "select">): BusinessSettings => {
  const rows = db
    .select({ key: settings.key, value: settings.value })
    .from(settings)
    .where(inArray(settings.key, ALL_BUSINESS_KEYS))
    .all();

  return resolveBusinessSettings(rows);
};

export const createSettingsRoutes = (getDb: () => Db) =>
  new Hono()
    .get("/", (c) => {
      const db = getDb();

      return c.json({ settings: loadBusinessSettings(db) });
    })
    .put("/", jsonValidator(businessSettingsSchema), (c) => {
      const db = getDb();
      const body = c.req.valid("json");

      const entries: { key: string; value: string }[] = [
        { key: BUSINESS_SETTING_KEYS.businessName, value: body.businessName },
        { key: BUSINESS_SETTING_KEYS.businessPhone, value: body.businessPhone },
        {
          key: BUSINESS_SETTING_KEYS.paymentDetails,
          value: body.paymentDetails,
        },
        {
          key: BUSINESS_SETTING_KEYS.whatsappHeader,
          value: body.whatsappHeader,
        },
        {
          key: BUSINESS_SETTING_KEYS.whatsappFooter,
          value: body.whatsappFooter,
        },
      ];

      const saved = db.transaction(
        (tx) => {
          for (const entry of entries) {
            tx.insert(settings)
              .values(entry)
              .onConflictDoUpdate({
                target: settings.key,
                set: { value: entry.value },
              })
              .run();
          }

          return loadBusinessSettings(tx);
        },
        { behavior: "immediate" }
      );

      return c.json({ settings: saved });
    });
