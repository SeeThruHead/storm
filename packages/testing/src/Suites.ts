import { env } from "node:process"
import type { ViteUserConfig } from "vitest/config"
import { coverageWarnings, fullBar } from "./CoverageBar.ts"
import { unsteadyTests } from "./Flaky.ts"

export type Config = ViteUserConfig

export type Environment = Readonly<Record<string, string | undefined>>

type Coverage = NonNullable<NonNullable<Config["test"]>["coverage"]>

const testTimeout = 20_000

export const fullCoverage = (
  include: ReadonlyArray<string>,
  exclude: ReadonlyArray<string>,
  environment: Environment
): Coverage => ({
  enabled: environment["VITEST_COVERAGE"] === "on",
  provider: "istanbul",
  include: [...include],
  exclude: ["**/*.test.ts", "**/*.testing.ts", "**/*.stories.ts", ...exclude],
  reporter: ["text-summary", "json-summary", ["text", { skipFull: true }]]
})

export type PackageSuite = {
  readonly name: string
  readonly include?: ReadonlyArray<string>
  readonly covered?: ReadonlyArray<string>
  readonly uncovered?: ReadonlyArray<string>
  readonly sequential?: boolean
}

const inCi = (environment: Environment): boolean => Boolean(environment["CI"])

export const packageSuite = (suite: PackageSuite, environment: Environment = env): Config => ({
  test: {
    testTimeout,
    name: suite.name,
    include: [...(suite.include ?? ["src/**/*.test.ts"])],
    passWithNoTests: true,
    retry: inCi(environment) ? 2 : 0,
    ...(suite.sequential ? { sequence: { concurrent: false } } : {}),
    coverage: fullCoverage(suite.covered ?? ["src/**"], suite.uncovered ?? [], environment),
    reporters: [
      "default",
      coverageWarnings({ bar: fullBar, suite: suite.name, inCi: inCi(environment) }),
      unsteadyTests({ suite: suite.name, inCi: inCi(environment) })
    ]
  }
})
