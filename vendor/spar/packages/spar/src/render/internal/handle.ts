import { Effect, Option, Predicate, Schedule, Stream, SubscriptionRef } from "effect"
import type { Host } from "./dom.ts"

export const HandleTypeId = "~spar/Handle"

export type Handle = {
  readonly [HandleTypeId]: SubscriptionRef.SubscriptionRef<Option.Option<Host>>
}

export const isHandle = (value: unknown): value is Handle =>
  Predicate.hasProperty(value, HandleTypeId)

const attachWait = "1 second"

export const onThePage = (node: Host): Effect.Effect<Host> =>
  Effect.as(
    Effect.repeat(
      Effect.sync(() => node.isConnected),
      { until: (connected) => connected, schedule: Schedule.spaced("5 millis") },
    ),
    node,
  )

const flattened = <A>(found: Option.Option<ReadonlyArray<A>>): ReadonlyArray<A> =>
  Option.toArray(found).flat()

const attached = (self: Handle): Effect.Effect<ReadonlyArray<Host>> =>
  SubscriptionRef.changes(self[HandleTypeId]).pipe(
    Stream.map(Option.toArray),
    Stream.filter((nodes) => nodes.length > 0),
    Stream.runHead,
    Effect.flatMap((found) => Effect.forEach(flattened(found), onThePage)),
    Effect.timeoutOption(attachWait),
    Effect.map(flattened),
  )

export const withNode = (self: Handle, use: (node: Host) => void): Effect.Effect<void> =>
  Effect.map(attached(self), (nodes) => nodes.forEach(use))
