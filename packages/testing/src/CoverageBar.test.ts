import { describe, expect, it, vi } from "vitest"
import {
  annotations,
  coverageWarnings,
  fullBar,
  shortfalls,
  summariesOf,
  terminal,
  warningLines,
  type Summary
} from "./CoverageBar.ts"

const summary = (lines: number, branches = 100, functions = 100, statements = 100): Summary => ({
  lines: { pct: lines },
  branches: { pct: branches },
  functions: { pct: functions },
  statements: { pct: statements }
})

const coverageMap = (files: Readonly<Record<string, Summary>>) => ({
  files: () => Object.keys(files),
  fileCoverageFor: (file: string) => ({ toSummary: () => ({ toJSON: () => files[file] }) })
})

describe("shortfalls", () => {
  it("names each file under the bar with the metrics it misses, and leaves full files out", () => {
    const found = shortfalls(
      [
        { file: "src/a.ts", summary: summary(100) },
        { file: "src/b.ts", summary: summary(90, 75) }
      ],
      fullBar
    )

    expect(found).toEqual([
      {
        file: "src/b.ts",
        misses: [
          { metric: "lines", pct: 90, bar: 100 },
          { metric: "branches", pct: 75, bar: 100 }
        ]
      }
    ])
  })
})

describe("warningLines and annotations", () => {
  const found = [{ file: "src/b.ts", misses: [{ metric: "lines" as const, pct: 90, bar: 100 }] }]

  it("say nothing when coverage meets the bar", () => {
    expect(warningLines([])).toEqual([])
    expect(annotations([], "kernel")).toEqual([])
  })

  it("warn in plain words, without failing", () => {
    expect(warningLines(found)).toEqual([
      "Coverage is below the bar in 1 file(s). This is a warning, not a failure; add tests to bring it back up:",
      "  src/b.ts: lines 90% (bar 100%)"
    ])
  })

  it("annotate the file for the CI run", () => {
    expect(annotations(found, "kernel")).toEqual([
      "::warning file=src/b.ts,title=Coverage below the bar (kernel)::src/b.ts: lines 90% (bar 100%)"
    ])
  })
})

describe("summariesOf", () => {
  it("reads each file's summary from vitest's coverage map, relative to the root", () => {
    expect(summariesOf(coverageMap({ "/repo/src/a.ts": summary(80) }), "/repo")).toEqual([
      { file: "src/a.ts", summary: summary(80) }
    ])
  })

  it("reads nothing from a map it does not recognise", () => {
    expect(summariesOf(undefined, "/repo")).toEqual([])
    expect(summariesOf({ files: "not a function" }, "/repo")).toEqual([])
    expect(summariesOf({ files: () => ["/repo/x.ts"], fileCoverageFor: () => ({}) }, "/repo")).toEqual([])
  })
})

const written = (files: Readonly<Record<string, Summary>>, inCi: boolean): ReadonlyArray<string> => {
  const write = vi.fn<(text: string) => void>()
  coverageWarnings({ bar: fullBar, suite: "kernel", inCi }, { write }, "/repo").onCoverage?.(coverageMap(files))

  return write.mock.calls.map(([text]) => text)
}

describe("coverageWarnings", () => {
  it("prints the warning for a file under the bar", () => {
    const text = written({ "/repo/src/a.ts": summary(50) }, false).join("")

    expect(text).toContain("src/a.ts: lines 50% (bar 100%)")
    expect(text).not.toContain("::warning")
  })

  it("adds the CI annotation when running in CI", () => {
    expect(written({ "/repo/src/a.ts": summary(50) }, true).join("")).toContain(
      "::warning file=src/a.ts,title=Coverage below the bar (kernel)::src/a.ts: lines 50% (bar 100%)"
    )
  })

  it("prints nothing when every file meets the bar", () => {
    expect(written({ "/repo/src/a.ts": summary(100) }, true)).toEqual([])
  })

  it("writes to the terminal by default", () => {
    expect(() => terminal.write("")).not.toThrow()
    expect(coverageWarnings({ bar: fullBar, suite: "kernel", inCi: false }).onCoverage?.(undefined)).toBeUndefined()
  })
})
