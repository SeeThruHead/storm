import { mkdirSync, writeFileSync } from "node:fs"
import { join, resolve } from "node:path"
import { Schema } from "effect"
import type { Reporter, TestCase, TestModule } from "vitest/node"
import { terminal } from "./CoverageBar.ts"
import type { Output } from "./CoverageBar.ts"

export const UnsteadyTest = Schema.Struct({
  suite: Schema.String,
  file: Schema.String,
  test: Schema.String,
  failedAttempts: Schema.Finite,
  attempts: Schema.Finite,
  passed: Schema.Boolean
})

export type UnsteadyTest = typeof UnsteadyTest.Type

export const UnsteadyList = Schema.fromJsonString(Schema.Array(UnsteadyTest))

export const unsteadyFolder = resolve(import.meta.dirname, "..", "..", "..", ".flaky")

export type Attempted = {
  readonly file: string
  readonly test: string
  readonly retries: number
  readonly state: "passed" | "failed" | "skipped" | "pending"
}

const failedAttemptsOf = (attempted: Attempted): number =>
  attempted.state === "failed" ? attempted.retries + 1 : attempted.retries

export const unsteady = (suite: string, tests: ReadonlyArray<Attempted>): ReadonlyArray<UnsteadyTest> =>
  tests
    .filter((attempted) => attempted.state === "passed" || attempted.state === "failed")
    .filter((attempted) => failedAttemptsOf(attempted) > 0)
    .map((attempted) => ({
      suite,
      file: attempted.file,
      test: attempted.test,
      failedAttempts: failedAttemptsOf(attempted),
      attempts: attempted.retries + 1,
      passed: attempted.state === "passed"
    }))

const outcome = (test: UnsteadyTest): string =>
  `failed ${test.failedAttempts} of ${test.attempts} attempt(s)${test.passed ? ", then passed" : ""}`

export const unsteadyLines = (tests: ReadonlyArray<UnsteadyTest>): ReadonlyArray<string> =>
  tests.length === 0
    ? []
    : [
        `${tests.length} test(s) failed on at least one attempt. A retry may have passed them, but each is a flaky or broken test to look at:`,
        ...tests.map((test) => `  [${test.suite}] ${test.file} > ${test.test}: ${outcome(test)}`)
      ]

export const unsteadyAnnotations = (tests: ReadonlyArray<UnsteadyTest>): ReadonlyArray<string> =>
  tests.map(
    (test) => `::warning file=${test.file},title=Failed on an attempt (${test.suite})::${test.test}: ${outcome(test)}`
  )

const attemptedOf = (testCase: TestCase): Attempted => ({
  file: testCase.module.relativeModuleId,
  test: testCase.fullName,
  retries: testCase.diagnostic()?.retryCount ?? 0,
  state: testCase.result().state
})

const testsIn = (modules: ReadonlyArray<TestModule>): ReadonlyArray<Attempted> =>
  modules.flatMap((module) => [...module.children.allTests()].map(attemptedOf))

export type Unsteadiness = { readonly suite: string; readonly inCi: boolean; readonly folder?: string }

const kept = (folder: string, suite: string, tests: ReadonlyArray<UnsteadyTest>): void => {
  mkdirSync(folder, { recursive: true })
  writeFileSync(join(folder, `${suite}.json`), Schema.encodeSync(UnsteadyList)(tests))
}

export const unsteadyTests = (unsteadiness: Unsteadiness, output: Output = terminal): Reporter => ({
  onTestRunEnd: (modules) => {
    const found = unsteady(unsteadiness.suite, testsIn(modules))

    if (found.length === 0) return
    kept(unsteadiness.folder ?? unsteadyFolder, unsteadiness.suite, found)
    const lines = [...unsteadyLines(found), ...(unsteadiness.inCi ? unsteadyAnnotations(found) : [])]
    output.write(`\n${lines.join("\n")}\n`)
  }
})
