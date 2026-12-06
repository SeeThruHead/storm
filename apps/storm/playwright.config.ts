import { defineConfig, devices } from "@playwright/test"
import { defineBddConfig } from "playwright-bdd"
import { sharedDataFor } from "./e2e/ownStorm.ts"

const port = Number(process.env["STORM_E2E_PORT"] ?? 4320)

const data = sharedDataFor(port)

const testDir = defineBddConfig({
  features: "e2e/features/*.feature",
  steps: "e2e/steps/*.ts",
  outputDir: "e2e/.features-gen"
})

export default defineConfig({
  testDir,
  forbidOnly: true,
  reporter: [["list"], ["./e2e/evidenceReporter.ts"]],
  use: { baseURL: `http://127.0.0.1:${port}`, trace: "retain-on-failure" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  globalTeardown: "./e2e/sharedTimings.ts",
  webServer: {
    command: `rm -rf ${data} && bun src/main.ts`,
    url: `http://127.0.0.1:${port}/`,
    env: { STORM_PORT: String(port), STORM_DATA_DIR: data, STORM_LOG_LEVEL: "Debug", SHELL: "/bin/bash" },
    reuseExistingServer: false,
    timeout: 20_000
  }
})
