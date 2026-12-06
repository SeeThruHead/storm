import { defineConfig, devices } from "@playwright/test"
import { defineBddConfig } from "playwright-bdd"

const port = 4320

const testDir = defineBddConfig({
  features: "e2e/features/*.feature",
  steps: "e2e/steps/*.ts",
  outputDir: "e2e/.features-gen"
})

export default defineConfig({
  testDir,
  forbidOnly: true,
  reporter: "list",
  use: { baseURL: `http://127.0.0.1:${port}`, trace: "retain-on-failure" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: "bun src/main.ts",
    url: `http://127.0.0.1:${port}/`,
    env: { STORM_PORT: String(port) },
    reuseExistingServer: false,
    timeout: 20_000
  }
})
