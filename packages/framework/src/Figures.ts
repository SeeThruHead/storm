import { Schema } from "effect"

export const MeasureKind = Schema.Literals(["rpc", "hop", "turn", "frame"])
export type MeasureKind = typeof MeasureKind.Type

const Millis = Schema.Finite.check(Schema.isGreaterThanOrEqualTo(0))

export const Sample = Schema.Struct({ kind: MeasureKind, name: Schema.NonEmptyString, millis: Millis })
export type Sample = typeof Sample.Type

export const Figure = Schema.Struct({
  kind: MeasureKind,
  name: Schema.NonEmptyString,
  count: Schema.Int.check(Schema.isGreaterThanOrEqualTo(1)),
  p50: Millis,
  p95: Millis,
  max: Millis
})
export type Figure = typeof Figure.Type

type Series = { readonly kind: MeasureKind; readonly name: string; readonly recent: ReadonlyArray<number> }

export type Window = Readonly<Record<string, Series>>

export const kept = 200

export const empty: Window = {}

const keyOf = (sample: Sample): string => `${sample.kind}:${sample.name}`

export const step = (window: Window, sample: Sample): Window => {
  const key = keyOf(sample)
  const recent = [...(window[key]?.recent ?? []), sample.millis].slice(-kept)

  return { ...window, [key]: { kind: sample.kind, name: sample.name, recent } }
}

const atRank = (sorted: ReadonlyArray<number>, share: number): number =>
  sorted[Math.max(0, Math.ceil(share * sorted.length) - 1)] ?? 0

const figureOf = (series: Series): ReadonlyArray<Figure> => {
  const sorted = series.recent.toSorted((left, right) => left - right)
  if (sorted.length === 0) return []

  return [
    {
      kind: series.kind,
      name: series.name,
      count: sorted.length,
      p50: atRank(sorted, 0.5),
      p95: atRank(sorted, 0.95),
      max: sorted.at(-1) ?? 0
    }
  ]
}

export const figures = (window: Window): ReadonlyArray<Figure> =>
  Object.values(window)
    .flatMap(figureOf)
    .toSorted((left, right) => left.kind.localeCompare(right.kind) || left.name.localeCompare(right.name))

export const budgets: Readonly<Record<MeasureKind, number>> = {
  rpc: 250,
  hop: 1500,
  turn: 60_000,
  frame: 50
}

export const isOver = (figure: Figure): boolean => figure.p95 > budgets[figure.kind]
