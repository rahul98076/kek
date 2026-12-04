import { useQuery } from "@tanstack/react-query";

import { api, readApiError, settingsQueryKeys } from "@/lib/api";

import type { BusinessSettings } from "../../shared/settings";

export const useBusinessSettings = () => {
  const query = useQuery({
    queryKey: settingsQueryKeys.business,
    queryFn: async (): Promise<BusinessSettings> => {
      const response = await api.api.settings.$get();

      if (!response.ok) {
        throw new Error(
          await readApiError(response, "Failed to load business settings")
        );
      }

      const data = await response.json();

      return data.settings;
    },
  });

  return {
    ...query,
    settings: query.data,
    isReady:
      query.isSuccess &&
      query.fetchStatus === "idle" &&
      query.data !== undefined,
  };
};
