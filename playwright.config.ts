import { defineConfig, devices } from "@playwright/test";
import { tmpdir } from "node:os";
import { join } from "node:path";

const port = 5288;

/**
 * End-to-end quiz tests against the Vite dev server, with results in a throwaway DuckDB file.
 * Locally this uses the installed Google Chrome (no Playwright browser download);
 * CI installs Chromium with `npx playwright install --with-deps chromium`.
 */
export default defineConfig({
  testDir: "e2e",
  fullyParallel: false,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL: `http://localhost:${port}`,
    ...devices["Desktop Chrome"],
    ...(process.env.CI ? {} : { channel: "chrome" }),
    trace: "retain-on-failure"
  },
  webServer: {
    command: `npx vite --port ${port} --strictPort`,
    url: `http://localhost:${port}/quiz.html`,
    reuseExistingServer: false,
    env: { QUIZ_RESULTS_DB: join(tmpdir(), `quiz-e2e-${process.pid}.duckdb`) }
  }
});
