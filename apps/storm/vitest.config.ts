import { packageSuite } from "@storm/testing/Suites.ts"
import { sparJsx } from "spar/transform/vite"
import { mergeConfig } from "vitest/config"

export default mergeConfig(
  packageSuite({ name: "storm", include: [], uncovered: ["src/main.ts", "src/client/main.ts", "**/*.d.ts"] }),
  {
    test: {
      projects: [
        {
          extends: true,
          plugins: [sparJsx],
          oxc: { jsx: { runtime: "automatic", importSource: "spar" } },
          test: { name: "storm-client", environment: "happy-dom", include: ["src/client/**/*.test.{ts,tsx}"] }
        },
        { extends: true, test: { name: "storm-server", include: ["src/server/**/*.test.ts"] } }
      ]
    }
  }
)
