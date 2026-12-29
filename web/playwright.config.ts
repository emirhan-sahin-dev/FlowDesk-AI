import { defineConfig } from "@playwright/test";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";

const port = 8964;
const baseURL = "http://127.0.0.1:" + port;
export default defineConfig({
  testDir: "tests",
  timeout: 18000,
  workers: 1,
  reporter: "list",
  use: {
    baseURL,
    viewport: { width: 1440, height: 910 },
    locale: "tr-TR",
    trace: "retain-on-failure",
    launchOptions: { executablePath: process.env.CHROMIUM_PATH || undefined },
  },
  webServer: {
    command:
      "python -m uvicorn backend.main:app --host 127.0.0.1 --port " + port,
    cwd: "..",
    url: baseURL + "/api/health",
    reuseExistingServer: false,
    timeout: 60000,
    env: {
      SQLITE_PATH: join(tmpdir(), "flowdesk-e2e-" + randomUUID() + ".db"),
      DATABASE_URL: "",
      REDIS_URL: "",
      DEMO_MODE: "true",
      CUSTOMER_CHAT_ENABLED: "true",
      OPENAI_API_KEY: "",
      COOKIE_SECURE: "false",
    },
  },
});
