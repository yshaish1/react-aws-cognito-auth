import { defineConfig } from "tsdown";

export default defineConfig({
  entry: ["src/index.ts"],
  format: ["esm", "cjs"],
  platform: "neutral",
  target: false,
  dts: true,
  minify: true,
  banner: { js: '"use client";' },
});
