import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import type { Plugin } from "vite";

import { parseChangelog } from "./src/shared/changelog";

const readLatestChangelogVersion = (): string | null => {
  const changelogPath = path.resolve(import.meta.dirname, "docs/CHANGELOG.md");

  try {
    const markdown = fs.readFileSync(changelogPath, "utf-8");

    return parseChangelog(markdown)[0]?.version ?? null;
  } catch {
    return null;
  }
};

const createBuildManifestPlugin = (
  buildId: string,
  latestVersion: string | null
): Plugin => ({
  name: "kek-build-manifest",
  apply: "build",
  writeBundle(options) {
    const outDir = options.dir ?? path.resolve(import.meta.dirname, "dist/web");

    fs.mkdirSync(outDir, { recursive: true });
    fs.writeFileSync(
      path.join(outDir, "build.json"),
      `${JSON.stringify({ buildId, latestVersion }, null, 2)}\n`,
      "utf-8"
    );
  },
});

export default defineConfig(({ command }) => {
  const buildId =
    command === "build"
      ? (process.env.KEK_BUILD_ID ??
        `${Date.now().toString(36)}-${crypto.randomBytes(4).toString("hex")}`)
      : "dev";

  const latestVersion = readLatestChangelogVersion();

  return {
    root: "src/web",
    plugins: [
      react(),
      tailwindcss(),
      createBuildManifestPlugin(buildId, latestVersion),
    ],
    define: {
      __KEK_BUILD_ID__: JSON.stringify(buildId),
    },
    resolve: {
      alias: {
        "@": path.resolve(import.meta.dirname, "src/web"),
        "@docs": path.resolve(import.meta.dirname, "docs"),
      },
    },
    build: {
      outDir: "../../dist/web",
      emptyOutDir: true,
    },
    server: {
      fs: {
        allow: [path.resolve(import.meta.dirname)],
      },
      proxy: {
        "/api": {
          target: "http://localhost:3000",
          changeOrigin: false,
        },
      },
    },
  };
});
