import { defineConfig } from "oxfmt";
import ultracite from "ultracite/oxfmt";

export default defineConfig({
  ...ultracite,
  // Keep one sentence per line in Markdown (semantic line breaks).
  proseWrap: "preserve",
});
