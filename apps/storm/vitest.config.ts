import { packageSuite } from "@storm/testing/Suites.ts"
import { sparJsx } from "spar/transform/vite"
import { mergeConfig } from "vitest/config"

const serverSide = [
  "/apps/storm/src/server/",
  "/apps/storm/src/contract.ts",
  "/packages/framework/",
  "/packages/identity/",
  "/packages/primitives/"
]

const contexts =
  /\/packages\/(graph|sessions|comms|work|artifacts|timeline|inbox|kernel|identity)\/src\/(Fake|Handlers|Sessions|Graph|TerminalsFake|Terminals|HeldTerminals|Flow|Network|PreferencesStore|keeper\/|agent\/)/

const isServerSide = (id: string): boolean => serverSide.some((part) => id.includes(part)) || contexts.test(id)

const clientJsx = {
  ...sparJsx,
  transform: (source: string, id: string) => (isServerSide(id) ? null : sparJsx.transform(source, id))
}

export default mergeConfig(
  packageSuite({ name: "storm", include: [], uncovered: ["src/main.ts", "src/client/main.ts", "**/*.d.ts"] }),
  {
    test: {
      projects: [
        {
          extends: true,
          plugins: [clientJsx],
          oxc: { jsx: { runtime: "automatic", importSource: "spar" } },
          test: { name: "storm-client", environment: "happy-dom", include: ["src/client/**/*.test.{ts,tsx}"] }
        },
        { extends: true, test: { name: "storm-server", include: ["src/server/**/*.test.ts"] } },
        { extends: true, test: { name: "storm-e2e-support", include: ["e2e/*.test.ts"] } }
      ]
    }
  }
)
