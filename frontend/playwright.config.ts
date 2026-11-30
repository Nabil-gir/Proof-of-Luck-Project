import { defineConfig } from "@playwright/test";

const localUrl = "http://127.0.0.1:3210";
const externalUrl = process.env.PLAYWRIGHT_BASE_URL;

export default defineConfig({
  testDir: "./e2e",
  use: {
    baseURL: externalUrl ?? localUrl,
    channel: process.env.PLAYWRIGHT_CHROMIUM_CHANNEL,
    locale: "fr-FR",
  },
  webServer: externalUrl
    ? undefined
    : {
        command: "npm run dev -- --hostname 127.0.0.1 --port 3210",
        url: localUrl,
        reuseExistingServer: !process.env.CI,
        timeout: 120_000,
        env: { NEXT_TELEMETRY_DISABLED: "1" },
      },
});
