import { HashMap, Option, Schema } from "effect"

export const CountKey = Schema.String.pipe(Schema.brand("CountKey"))
export type CountKey = typeof CountKey.Type

const separator = "\u001f"

export const countKey = (kind: string, actor: string, place: string): CountKey =>
  CountKey.make([kind, actor, place].join(separator))

export type KeyParts = { readonly kind: string; readonly actor: string; readonly place: string }

export const partsOf = (key: CountKey): KeyParts => {
  const [kind = "", actor = "", place = ""] = key.split(separator)
  return { kind, actor, place }
}

const Tally = Schema.HashMap(CountKey, Schema.Int)
type Tally = typeof Tally.Type

const Buckets = Schema.HashMap(Schema.Int, Tally)
type Buckets = typeof Buckets.Type

export const Counts = Schema.Struct({
  total: Tally,
  minutes: Buckets,
  hours: Buckets,
  newest: Schema.Int
})
export type Counts = typeof Counts.Type

const minute = 60_000
const hour = 60 * minute
const day = 24 * hour

const bucketOf = (at: number, width: number): number => Math.floor(at / width) * width

export const empty: Counts = { total: HashMap.empty(), minutes: HashMap.empty(), hours: HashMap.empty(), newest: 0 }

const addTally = (left: Tally, right: Tally): Tally =>
  HashMap.reduce(right, left, (sum, n, key) =>
    HashMap.set(sum, key, Option.getOrElse(HashMap.get(sum, key), () => 0) + n)
  )

const addBuckets = (left: Buckets, right: Buckets): Buckets =>
  HashMap.reduce(right, left, (sum, tally, bucket) =>
    HashMap.set(
      sum,
      bucket,
      Option.match(HashMap.get(sum, bucket), { onNone: () => tally, onSome: (was) => addTally(was, tally) })
    )
  )

const recent = (buckets: Buckets, width: number, span: number, newest: number): Buckets =>
  HashMap.filter(buckets, (_, bucket) => bucket >= bucketOf(newest - span, width))

export const combine = (left: Counts, right: Counts): Counts => {
  const newest = Math.max(left.newest, right.newest)
  return {
    total: addTally(left.total, right.total),
    minutes: recent(addBuckets(left.minutes, right.minutes), minute, hour, newest),
    hours: recent(addBuckets(left.hours, right.hours), hour, day, newest),
    newest
  }
}

export const one = (at: number, key: CountKey): Counts => {
  const tally: Tally = HashMap.make([key, 1])
  return {
    total: tally,
    minutes: HashMap.make([bucketOf(at, minute), tally]),
    hours: HashMap.make([bucketOf(at, hour), tally]),
    newest: at
  }
}

const rekeyTally = (tally: Tally, rekey: (key: CountKey) => CountKey): Tally =>
  HashMap.reduce(tally, HashMap.empty<CountKey, number>(), (sum, n, key) =>
    addTally(sum, HashMap.make([rekey(key), n]))
  )

export const rekeyed = (counts: Counts, rekey: (key: CountKey) => CountKey): Counts => ({
  ...counts,
  total: rekeyTally(counts.total, rekey),
  minutes: HashMap.map(counts.minutes, (tally) => rekeyTally(tally, rekey)),
  hours: HashMap.map(counts.hours, (tally) => rekeyTally(tally, rekey))
})

const sinceIn = (buckets: Buckets, from: number): Tally =>
  HashMap.reduce(buckets, HashMap.empty<CountKey, number>(), (sum, tally, bucket) =>
    bucket >= from ? addTally(sum, tally) : sum
  )

export const since = (counts: Counts, from: Option.Option<number>): Tally =>
  Option.match(from, {
    onNone: () => counts.total,
    onSome: (start) =>
      start >= counts.newest - hour
        ? sinceIn(counts.minutes, bucketOf(start, minute))
        : sinceIn(counts.hours, bucketOf(start, hour))
  })

export const entries = (tally: Tally): ReadonlyArray<readonly [KeyParts, number]> =>
  Array.from(tally, ([key, n]) => [partsOf(key), n] as const)
