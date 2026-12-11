import { Option, Stream } from "effect"

type Sent = Option.Option<ReadonlyArray<number>>

const sizes = (parts: ReadonlyArray<{ readonly length: number }>): ReadonlyArray<number> =>
  parts.map((part) => part.length)

const fresh = <A>(seen: ReadonlyArray<number>, parts: ReadonlyArray<ReadonlyArray<A>>): ReadonlyArray<A> =>
  parts.flatMap((part, index) => part.slice(seen[index] ?? 0))

const grown = <A>(
  sent: Sent,
  parts: ReadonlyArray<ReadonlyArray<A>>
): readonly [Sent, ReadonlyArray<ReadonlyArray<A>>] => {
  const batch = fresh(
    Option.getOrElse(sent, () => []),
    parts
  )

  const next = Option.some(sizes(parts))

  if (Option.isSome(sent) && batch.length === 0) return [next, []]

  return [next, [batch]]
}

export const batches = <A, E, R>(
  snapshots: Stream.Stream<ReadonlyArray<ReadonlyArray<A>>, E, R>
): Stream.Stream<ReadonlyArray<A>, E, R> => Stream.mapAccum(snapshots, (): Sent => Option.none(), grown)
