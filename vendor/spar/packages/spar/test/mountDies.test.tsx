import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { View } from "spar"
import * as Testing from "spar/testing"

const Plain = Effect.fn("Plain")(
  function* () {
    return yield* Effect.succeed({ text: "here" })
  },
  Effect.map((props) => <p>{props.text}</p>),
)

const Dies = Effect.fn("Dies")(
  function* () {
    return yield* Effect.die("it broke")
  },
  Effect.map(() => <p>never</p>),
)

const Late = Effect.fn("Late")(
  function* () {
    yield* Effect.sleep("10 millis")

    return yield* Effect.die("it broke later")
  },
  Effect.map(() => <p>never</p>),
)

const diedOf = (mounting: Effect.Effect<void>) => Effect.map(Effect.exit(mounting), String)

describe("a component that dies as a test mounts it", () => {
  it.live("fails the test with what it died of, not with what it never drew", () =>
    Effect.gen(function* () {
      expect(yield* diedOf(Effect.scoped(Testing.mount(Dies)))).toContain("it broke")
      expect(yield* diedOf(Effect.scoped(Testing.mount(() => View.mount(Plain, {}))))).toContain(
        "SPAR_COMPONENT_WITHOUT_A_NAME",
      )
    }),
  )

  it.live("goes on when nothing died, or not yet", () =>
    Effect.gen(function* () {
      yield* Testing.mount(Plain)
      yield* Testing.findText("here")
      expect(yield* diedOf(Effect.scoped(Testing.mount(Late)))).toContain("Success")
      yield* Testing.mount(Late)
      yield* Effect.sleep("30 millis")
    }),
  )
})
