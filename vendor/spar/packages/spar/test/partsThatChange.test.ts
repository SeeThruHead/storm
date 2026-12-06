import { describe, expect, it, vi } from "@effect/vitest"
import { Effect, Ref, Schema, Stream, SubscriptionRef } from "effect"
import { Part, Reactive } from "spar"
import { withParts } from "../src/render/internal/parts.ts"
import { Direct, isReactive, observed } from "../src/render/internal/reactive.ts"

const isRecord = Schema.is(Schema.Record(Schema.String, Schema.Unknown))

describe("a part that changes", () => {
  it("has to have a value now", () => {
    const later = Reactive.make(Effect.succeed(Part.make({ title: "a" })), Stream.empty)
    const inside = Reactive.make(Effect.succeed("a"), Stream.empty)
    const title = withParts({ use: Reactive.succeed(Part.make({ title: inside })) }, "a")["title"]

    expect(() => withParts({ use: later }, "a")).toThrow("SPAR_NO_VALUE_NOW")
    expect(() => isReactive(title) && title[Direct]?.read()).toThrow("SPAR_NO_VALUE_NOW")
  })

  it.live("may not grow, be another's, or stop being a part", () =>
    Effect.gen(function* () {
      const now = yield* Ref.make<unknown>(Part.make({ title: "a", style: { top: "1px" } }))
      const read = { get: Ref.get(now), read: () => Ref.getUnsafe(now) }
      const source = Reactive.map(Reactive.succeed(0), () => read.read())
      const attributes = withParts({ use: source }, "a")
      const title = attributes["title"]
      const value = isReactive(title) ? title.get : Effect.succeed("not followed")

      expect(yield* value).toBe("a")
      yield* Ref.set(now, Part.make({ title: "b" }))
      expect(yield* value).toBe("b")
      yield* Ref.set(now, null)
      expect(yield* value).toBe(undefined)
      yield* Ref.set(now, Part.make({ title: "b", id: "new" }))
      expect(String(yield* Effect.exit(value))).toContain("SPAR_PART_GREW")
      yield* Ref.set(now, { "~spar/Part": { title: "b", style: "top: 2px" } })

      const style = attributes["style"]
      const top = isRecord(style) ? style["top"] : undefined
      const topNow = isReactive(top) ? top.get : Effect.succeed("not followed")

      expect(String(yield* Effect.exit(topNow))).toContain("SPAR_ATTRIBUTE_NOT_SET")
      yield* Ref.set(now, null)
      expect(yield* topNow).toBe(undefined)
      yield* Ref.set(now, "text")
      expect(String(yield* Effect.exit(value))).toContain("SPAR_ATTRIBUTE_NOT_SET")
      yield* Ref.set(now, Part.forInput({ title: "c" }))
      expect(String(yield* Effect.exit(value))).toContain("SPAR_ATTRIBUTE_NOT_SET")
    }),
  )

  it.live("says each value once as a stream", () =>
    Effect.gen(function* () {
      const inner = yield* SubscriptionRef.make("x")
      const followedInner = yield* Reactive.fromStream("x", SubscriptionRef.changes(inner))
      const source = Reactive.map(Reactive.succeed(0), () => Part.make({ title: followedInner }))
      const title = withParts({ use: source }, "a")["title"]
      const all = yield* Ref.make<ReadonlyArray<unknown>>([])

      if (!isReactive(title)) return yield* Effect.die("not followed")

      yield* Effect.forkScoped(
        Stream.runForEach(title.changes, (value) => Ref.update(all, (now) => [...now, value])),
      )
      yield* Effect.sleep("20 millis")
      yield* SubscriptionRef.set(inner, "y")
      yield* Effect.sleep("20 millis")
      expect(yield* Ref.get(all)).toEqual(["x", "y"])

      const seen = vi.fn<(value: unknown) => void>()

      yield* observed(title, seen)
      yield* SubscriptionRef.set(inner, "z")
      yield* Effect.sleep("20 millis")
      expect(seen).toHaveBeenCalledExactlyOnceWith("z")
    }),
  )
})
