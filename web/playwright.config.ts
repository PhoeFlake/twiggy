import { defineConfig } from "@playwright/test";

const baseURL = process.env.E2E_BASE_URL || "http://127.0.0.1:3123";

export default defineConfig({
  testDir: "./tests",
  timeout: 30_000,
  use: {
    baseURL,
    viewport: { width: 390, height: 844 },
  },
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : {
        command: "npx next start -p 3123 -H 127.0.0.1",
        url: "http://127.0.0.1:3123/login",
        reuseExistingServer: !process.env.CI,
        timeout: 30_000,
      },
});
