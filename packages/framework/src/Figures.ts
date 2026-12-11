import { Chunk, HashMap, Schema } from "effect"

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

const ordered = (unordered: ReadonlyArray<Figure>): ReadonlyArray<Figure> =>
  unordered.toSorted((left, right) => left.kind.localeCompare(right.kind) || left.name.localeCompare(right.name))

export const figures = (window: Window): ReadonlyArray<Figure> => ordered(Object.values(window).flatMap(figureOf))

const seriesOf = (group: ReadonlyArray<Sample> = []): ReadonlyArray<Series> =>
  group
    .slice(0, 1)
    .map((first) => ({ kind: first.kind, name: first.name, recent: group.map((sample) => sample.millis) }))

export const pooled = (samples: ReadonlyArray<Sample>): ReadonlyArray<Figure> =>
  ordered(Object.values(Object.groupBy(samples, keyOf)).flatMap(seriesOf).flatMap(figureOf))

export const keptSamples = 10_000

export type Log = { readonly next: number; readonly held: Chunk.Chunk<Sample> }

export const emptyLog: Log = { next: 0, held: Chunk.empty() }

export const logged = (log: Log, sample: Sample): Log => {
  const held = Chunk.append(log.held, sample)

  return { next: log.next + 1, held: Chunk.size(held) > keptSamples ? Chunk.drop(held, 1) : held }
}

const Point = Schema.Int.check(Schema.isGreaterThanOrEqualTo(0))

export const SamplesFrom = Schema.Struct({ from: Point })

export const SamplesPage = Schema.Struct({
  samples: Schema.Array(Sample),
  next: Point,
  inFlight: Schema.optionalKey(Schema.Array(Sample))
})

export type SamplesPage = typeof SamplesPage.Type

export type Departure = { readonly kind: MeasureKind; readonly name: string; readonly at: number }

export type InFlight = HashMap.HashMap<string, Departure>

export const noneInFlight: InFlight = HashMap.empty()

export const departed = (pending: InFlight, key: string, departure: Departure): InFlight =>
  HashMap.set(pending, key, departure)

export const arrived = (pending: InFlight, key: string): InFlight => HashMap.remove(pending, key)

export const inFlightAt = (pending: InFlight, now: number): ReadonlyArray<Sample> =>
  Array.from(HashMap.values(pending), (departure) => ({
    kind: departure.kind,
    name: departure.name,
    millis: Math.max(0, now - departure.at)
  }))

export const samplesFrom = (log: Log, from: number, inFlight: ReadonlyArray<Sample> = []): SamplesPage => {
  const first = log.next - Chunk.size(log.held)

  return {
    samples: Chunk.toReadonlyArray(Chunk.drop(log.held, Math.max(0, from - first))),
    next: log.next,
    inFlight
  }
}

export const budgets: Readonly<Record<MeasureKind, number>> = {
  rpc: 250,
  hop: 1500,
  turn: 60_000,
  frame: 50
}

export const isOver = (figure: Figure): boolean => figure.p95 > budgets[figure.kind]

export const fewestToJudge = 20

export type Verdict = "within" | "over" | "too few to judge"

export const verdictOf = (figure: Figure): Verdict => {
  if (figure.count < fewestToJudge) return "too few to judge"

  return isOver(figure) ? "over" : "within"
}

export const overBudget = (measured: ReadonlyArray<Figure>): ReadonlyArray<Figure> =>
  measured.filter((figure) => verdictOf(figure) === "over")

export const reportLine = (figure: Figure): string =>
  `${figure.kind} ${figure.name}: p95 ${figure.p95} ms of ${budgets[figure.kind]} ms over ${figure.count} samples, ${verdictOf(figure)}`
