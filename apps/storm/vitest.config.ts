import { packageSuite } from "@storm/testing/Suites.ts"
import { mergeConfig } from "vitest/config"

export default mergeConfig(
  packageSuite({ name: "storm", include: [], uncovered: ["src/main.ts", "src/client/main.ts", "**/*.d.ts"] }),
  {
    test: {
      projects: [
        {
          extends: true,
          test: { name: "storm-client", environment: "happy-dom", include: ["src/client/**/*.test.ts"] }
        },
        { extends: true, test: { name: "storm-server", include: ["src/server/**/*.test.ts"] } },
        { extends: true, test: { name: "storm-e2e-support", include: ["e2e/*.test.ts"] } }
      ]
    }
  }
)
