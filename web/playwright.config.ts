import { defineConfig } from "@playwright/test";

const apiPort = process.env.WORKBENCH_TEST_API_PORT ?? "8000";
const webPort = process.env.WORKBENCH_TEST_WEB_PORT ?? "5173";
const apiUrl = `http://127.0.0.1:${apiPort}`;
const webUrl = `http://127.0.0.1:${webPort}`;

export default defineConfig({
  testDir: "./e2e",
  snapshotPathTemplate: "{testDir}/__snapshots__/{arg}{ext}",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  expect: {
    toHaveScreenshot: {
      animations: "disabled",
      maxDiffPixelRatio: 0.02,
      threshold: 0.2,
    },
  },
  use: {
    baseURL: webUrl,
    viewport: { width: 1440, height: 900 },
    trace: "retain-on-failure",
  },
  webServer: [
    {
      command: `cd .. && (test -x ./llm-eval-hub || blood build -o ./llm-eval-hub) && ./llm-eval-hub --e2e-seed --catalog /tmp/llm-eval-e2e-catalog --port ${apiPort}`,
      url: `${apiUrl}/datasets`,
      reuseExistingServer: false,
      timeout: 180_000,
      env: { WORKBENCH_TEST_API_PORT: apiPort },
    },
    {
      command: `npm run preview -- --port ${webPort} --strictPort`,
      url: webUrl,
      reuseExistingServer: false,
      env: { WORKBENCH_TEST_API: apiUrl },
    },
  ],
});
