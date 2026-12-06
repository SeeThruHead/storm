import { describe, it } from "@effect/vitest"
import { Context, Effect, Layer, Ref, Schedule } from "effect"
import { Renderer } from "spar"
import { layer } from "../src/renderer/terminal.ts"

describe("the terminal renderer", () => {
  it.live("still prints after the garbage collector has run", () =>
    Effect.gen(function* () {
      const frames = yield* Ref.make<ReadonlyArray<string>>([])
      const context = yield* Layer.build(
        layer((frame) => Ref.update(frames, (all) => [...all, frame])),
      )
      const target: HTMLElement = Reflect.get(Context.get(context, Renderer.Renderer), "target")

      yield* Effect.sleep("20 millis")
      yield* Effect.sync(() => Bun.gc(true))
      yield* Effect.sync(() => target.append(target.ownerDocument.createTextNode("one")))
      yield* Effect.repeat(Ref.get(frames), {
        until: (all) => all.at(-1) === "one",
        schedule: Schedule.spaced("5 millis"),
      }).pipe(Effect.timeout("4 seconds"))
    }).pipe(Effect.scoped),
  )
})
