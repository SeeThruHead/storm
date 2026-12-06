import { packageSuite } from "@storm/testing/Suites.ts"
import { sparJsx } from "spar/transform/vite"
import { mergeConfig } from "vitest/config"

export default mergeConfig(
  packageSuite({
    name: "design-system",
    include: ["src/**/*.test.ts", "src/**/*.test.tsx"],
    uncovered: ["**/*.d.ts", "src/avatars/sprites.ts", "src/test/**"]
  }),
  {
    plugins: [sparJsx],
    oxc: { jsx: { runtime: "automatic", importSource: "spar" } },
    test: { environment: "happy-dom" }
  }
)
