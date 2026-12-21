import react from "@vitejs/plugin-react";
import { playwright } from "@vitest/browser-playwright";
import { defineConfig } from "vitest/config";

const v = process.env.REACT === "18" ? "18" : "";

export default defineConfig({
  plugins: [react()],
  // Parallel runs must not share a cache.
  cacheDir: `node_modules/.vite-test/${v || "19"}-${process.env.BROWSER ?? "all"}`,
  optimizeDeps: {
    include: [
      "react",
      "react-dom",
      "react-dom/client",
      "react/jsx-dev-runtime",
      "vitest-browser-react",
      "amazon-cognito-identity-js",
    ],
  },
  define: { __REACT__: JSON.stringify(v || "19") },
  resolve: v
    ? {
        alias: ["react-dom", "react"].map((name) => ({
          find: new RegExp(`^${name}(?=/|$)`),
          replacement: `${import.meta.dirname}/tests/react18/node_modules/${name}`,
        })),
      }
    : {},
  test: {
    include: ["tests/**/*.test.tsx"],
    maxWorkers: 3,
    browser: {
      enabled: true,
      headless: true,
      provider: playwright(),
      screenshotFailures: false,
      viewport: { width: 900, height: 700 },
      instances: (["chromium", "firefox", "webkit"] as const)
        .filter((browser) => !process.env.BROWSER || browser === process.env.BROWSER)
        .map((browser) => ({ browser })),
    },
  },
});
