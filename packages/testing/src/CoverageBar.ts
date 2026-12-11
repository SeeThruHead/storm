import { relative } from "node:path"
import { cwd, stdout } from "node:process"
import { Option, Predicate, Schema } from "effect"
import type { Reporter } from "vitest/node"

export const metrics = ["lines", "branches", "functions", "statements"] as const

export type Metric = (typeof metrics)[number]

export type Bar = Readonly<Record<Metric, number>>

export const fullBar: Bar = { lines: 100, branches: 100, functions: 100, statements: 100 }

const Counts = Schema.Struct({ pct: Schema.Finite })

export const Summary = Schema.Struct({ lines: Counts, branches: Counts, functions: Counts, statements: Counts })

export type Summary = typeof Summary.Type

export type FileSummary = { readonly file: string; readonly summary: Summary }

export type Miss = { readonly metric: Metric; readonly pct: number; readonly bar: number }

export type Shortfall = { readonly file: string; readonly misses: ReadonlyArray<Miss> }

export const shortfalls = (files: ReadonlyArray<FileSummary>, bar: Bar): ReadonlyArray<Shortfall> =>
  files
    .map(({ file, summary }) => ({
      file,
      misses: metrics
        .filter((metric) => summary[metric].pct < bar[metric])
        .map((metric) => ({ metric, pct: summary[metric].pct, bar: bar[metric] }))
    }))
    .filter((shortfall) => shortfall.misses.length > 0)

const described = (misses: ReadonlyArray<Miss>): string =>
  misses.map((miss) => `${miss.metric} ${miss.pct}% (bar ${miss.bar}%)`).join(", ")

export const warningLines = (found: ReadonlyArray<Shortfall>): ReadonlyArray<string> =>
  found.length === 0
    ? []
    : [
        `Coverage is below the bar in ${found.length} file(s). This is a warning, not a failure; add tests to bring it back up:`,
        ...found.map((shortfall) => `  ${shortfall.file}: ${described(shortfall.misses)}`)
      ]

export const annotations = (found: ReadonlyArray<Shortfall>, suite: string): ReadonlyArray<string> =>
  found.map(
    (shortfall) =>
      `::warning file=${shortfall.file},title=Coverage below the bar (${suite})::${shortfall.file}: ${described(shortfall.misses)}`
  )

const invoke = (value: unknown, method: string, ...args: ReadonlyArray<unknown>): unknown => {
  if (!Predicate.hasProperty(value, method)) return undefined
  const found = value[method]

  return Predicate.isFunction(found) ? Reflect.apply(found, value, args) : undefined
}

const fileSummary =
  (map: unknown, root: string) =>
  (file: string): Option.Option<FileSummary> =>
    Schema.decodeUnknownOption(Summary)(
      invoke(invoke(invoke(map, "fileCoverageFor", file), "toSummary"), "toJSON")
    ).pipe(Option.map((summary) => ({ file: relative(root, file), summary })))

export const summariesOf = (map: unknown, root: string): ReadonlyArray<FileSummary> =>
  Schema.decodeUnknownOption(Schema.Array(Schema.String))(invoke(map, "files")).pipe(
    Option.map((files) => files.flatMap((file) => Option.toArray(fileSummary(map, root)(file)))),
    Option.getOrElse(() => [])
  )

export type Output = { readonly write: (text: string) => void }

export const terminal: Output = {
  write: (text) => {
    stdout.write(text)
  }
}

export type Warnings = { readonly bar: Bar; readonly suite: string; readonly inCi: boolean }

const reportLines = (found: ReadonlyArray<Shortfall>, warnings: Warnings): ReadonlyArray<string> => [
  ...warningLines(found),
  ...(warnings.inCi ? annotations(found, warnings.suite) : [])
]

export const coverageWarnings = (warnings: Warnings, output: Output = terminal, root: string = cwd()): Reporter => ({
  onCoverage: (map) => {
    const lines = reportLines(shortfalls(summariesOf(map, root), warnings.bar), warnings)

    if (lines.length === 0) return

    output.write(`\n${lines.join("\n")}\n`)
  }
})
