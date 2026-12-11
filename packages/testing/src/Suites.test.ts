import { describe, expect, it } from "vitest"
import { env } from "node:process"
import { packageSuite } from "./Suites.ts"

describe("packageSuite", () => {
  it("runs a package's src tests, passes a package with none yet, and measures coverage only when asked", () => {
    const quiet = packageSuite({ name: "kernel" }, {}).test
    const measured = packageSuite({ name: "kernel" }, { VITEST_COVERAGE: "on" }).test

    expect(quiet?.include).toEqual(["src/**/*.test.ts"])
    expect(quiet?.passWithNoTests).toBe(true)
    expect(quiet?.coverage?.enabled).toBe(false)
    expect(measured?.coverage?.enabled).toBe(true)
  })

  it("covers src by default, leaving test files and the files a package lists as uncovered out", () => {
    const lint = packageSuite(
      { name: "lint", include: ["*.test.ts"], covered: ["*.ts"], uncovered: ["fixtures/**"] },
      {}
    )

    const coverage = lint.test?.coverage

    expect(lint.test?.include).toEqual(["*.test.ts"])
    expect(coverage).toMatchObject({ include: ["*.ts"] })
    expect(coverage).toMatchObject({ exclude: ["**/*.test.ts", "**/*.testing.ts", "**/*.stories.ts", "fixtures/**"] })
    expect(packageSuite({ name: "kernel" }, {}).test?.coverage).toMatchObject({ include: ["src/**"] })
  })

  it("retries a failing test twice in CI only", () => {
    expect(packageSuite({ name: "kernel" }, { CI: "true" }).test?.retry).toBe(2)
    expect(packageSuite({ name: "kernel" }, {}).test?.retry).toBe(0)
  })

  it("runs tests one after another when a suite shares state", () => {
    expect(packageSuite({ name: "sessions", sequential: true }, {}).test?.sequence).toEqual({ concurrent: false })
    expect(packageSuite({ name: "sessions" }, {}).test?.sequence).toBeUndefined()
  })
})

describe("packageSuite without an environment", () => {
  it("reads the process environment", () => {
    const fromProcess = packageSuite({ name: "kernel" }, env).test

    expect(packageSuite({ name: "kernel" }).test?.retry).toBe(fromProcess?.retry)
    expect(packageSuite({ name: "kernel" }).test?.coverage?.enabled).toBe(fromProcess?.coverage?.enabled)
  })
})
