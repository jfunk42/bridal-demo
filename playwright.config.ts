import { defineConfig, devices } from "@playwright/test";
import { resolve } from "node:path";

export default defineConfig({
  testDir: "./tests",
  fullyParallel: false,
  workers: 1,
  timeout: 60000,
  use: { ...devices["Desktop Chrome"], trace: "retain-on-failure" },
  webServer: [
    { command: "npm run test:serve -w @bridal-demo/api", url: "http://127.0.0.1:4100/health", env: { NODE_ENV: "test", API_DATA_FILE: resolve(".data/browser-tests.sqlite") }, reuseExistingServer: false },
    { command: "npm run dev -w @bridal-demo/remix", url: "http://localhost:3000", timeout: 120000, reuseExistingServer: false },
    { command: "npm run dev -w @bridal-demo/nuxt", url: "http://localhost:3001", timeout: 120000, reuseExistingServer: false },
    { command: "npm run dev -w @bridal-demo/next", url: "http://localhost:3002", timeout: 120000, reuseExistingServer: false }
  ]
});
