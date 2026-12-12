import { useEffect, useState } from "react";
import { z } from "zod";

export const CHECK_INTERVAL_MS = 5 * 60 * 1000;

const versionResponseSchema = z.object({
  buildId: z.string().min(1),
  latestVersion: z.string().min(1).nullable(),
});

export const useUpdateAvailable = (): boolean => {
  const [updateAvailable, setUpdateAvailable] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let intervalId: ReturnType<typeof setInterval> | null = null;

    const checkVersion = async (): Promise<void> => {
      try {
        // Use native fetch so version polling never observes X-DB-Generation
        // and never remounts routes across ordinary deployment restarts.
        const response = await fetch("/api/version", { cache: "no-store" });

        if (!response.ok || cancelled) {
          return;
        }

        const parsed = versionResponseSchema.safeParse(await response.json());

        if (!parsed.success || cancelled) {
          return;
        }

        if (
          parsed.data.buildId !== "dev" &&
          parsed.data.buildId !== __KEK_BUILD_ID__
        ) {
          setUpdateAvailable(true);
        }
      } catch {
        // Ignore transient network errors and retry on the next trigger.
      }
    };

    const handleVisibilityOrFocus = (): void => {
      if (document.visibilityState === "visible") {
        void checkVersion();
      }
    };

    if (__KEK_BUILD_ID__ !== "dev" && !updateAvailable) {
      void checkVersion();

      intervalId = setInterval(() => {
        if (document.visibilityState === "visible") {
          void checkVersion();
        }
      }, CHECK_INTERVAL_MS);

      window.addEventListener("focus", handleVisibilityOrFocus);
      document.addEventListener("visibilitychange", handleVisibilityOrFocus);
    }

    return () => {
      cancelled = true;

      if (intervalId !== null) {
        clearInterval(intervalId);
      }

      window.removeEventListener("focus", handleVisibilityOrFocus);
      document.removeEventListener("visibilitychange", handleVisibilityOrFocus);
    };
  }, [updateAvailable]);

  return updateAvailable;
};
