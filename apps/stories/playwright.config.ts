import { defineConfig, devices } from "@playwright/test"

const port = Number(process.env["STORIES_PLAY_PORT"] ?? 4410)

export default defineConfig({
  testDir: "play",
  forbidOnly: true,
  reporter: "list",
  use: { baseURL: `http://127.0.0.1:${port}`, trace: "retain-on-failure" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: `bun run --silent vite preview --port ${port} --strictPort`,
    url: `http://127.0.0.1:${port}/`,
    reuseExistingServer: false,
    timeout: 20_000
  }
})
