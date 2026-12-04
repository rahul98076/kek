import { hc } from "hono/client";
import { useEffect, useState } from "react";

import type { AppType } from "../server/app";

const api = hc<AppType>("/");

type Health = "checking" | "ok" | "down";

export const App = () => {
  const [health, setHealth] = useState<Health>("checking");

  useEffect(() => {
    const check = async () => {
      try {
        const res = await api.api.health.$get();
        setHealth(res.ok ? "ok" : "down");
      } catch {
        setHealth("down");
      }
    };

    void check();
  }, []);

  return (
    <main className="mx-auto max-w-xl p-6">
      <h1 className="text-2xl font-semibold">kek</h1>
      <p className="mt-2 text-gray-600">Server: {health}</p>
    </main>
  );
};
