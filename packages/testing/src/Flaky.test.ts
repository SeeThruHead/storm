import { assert, describe, it } from "@effect/vitest"
import { unsteady, unsteadyAnnotations, unsteadyLines } from "./Flaky.ts"

const attempted = (test: string, retries: number, state: "passed" | "failed" | "skipped") => ({
  file: "src/Queue.test.ts",
  test,
  retries,
  state
})

describe("tests that failed on an attempt", () => {
  it("are those a retry passed and those that failed on every attempt, and no others", () => {
    const found = unsteady("primitives", [
      attempted("steady", 0, "passed"),
      attempted("passed on its second attempt", 1, "passed"),
      attempted("failed every attempt", 2, "failed"),
      attempted("skipped", 0, "skipped")
    ])

    assert.deepStrictEqual(found, [
      {
        suite: "primitives",
        file: "src/Queue.test.ts",
        test: "passed on its second attempt",
        failedAttempts: 1,
        attempts: 2,
        passed: true
      },
      {
        suite: "primitives",
        file: "src/Queue.test.ts",
        test: "failed every attempt",
        failedAttempts: 3,
        attempts: 3,
        passed: false
      }
    ])
  })

  it("are listed with how many attempts failed, and as CI warnings", () => {
    const found = unsteady("primitives", [attempted("passed on its second attempt", 1, "passed")])

    assert.deepStrictEqual(unsteadyLines(found), [
      "1 test(s) failed on at least one attempt. A retry may have passed them, but each is a flaky or broken test to look at:",
      "  [primitives] src/Queue.test.ts > passed on its second attempt: failed 1 of 2 attempt(s), then passed"
    ])
    assert.deepStrictEqual(unsteadyAnnotations(found), [
      "::warning file=src/Queue.test.ts,title=Failed on an attempt (primitives)::passed on its second attempt: failed 1 of 2 attempt(s), then passed"
    ])
  })

  it("print nothing when every test passed on its first attempt", () => {
    assert.deepStrictEqual(unsteadyLines(unsteady("primitives", [attempted("steady", 0, "passed")])), [])
  })
})
