import { describe, expect, it } from "@effect/vitest"
import { fireEvent, screen } from "@testing-library/dom"
import { Effect, Ref, Schema } from "effect"
import { Handle, Part, Props, Renderer, Server, UiState, View } from "spar"
import type { Action, Reactive } from "spar"
import * as Testing from "spar/testing"

type Given = {
  readonly pressed: boolean
  readonly hint: Reactive.Reactive<string>
  readonly onToggle: Action
}

const partOf = ({ pressed, hint, onToggle }: Given): Part.Part =>
  Part.make({
    type: "button",
    title: hint,
    "aria-pressed": pressed,
    "aria-describedby": pressed ? "on" : null,
    style: { top: pressed ? "1px" : "0px" },
    onClick: pressed ? [onToggle, onToggle, onToggle] : onToggle,
  })

const Toggle = Props.view({
  pressed: Schema.Boolean,
  which: Schema.Boolean,
  one: Props.Handle,
  hints: Schema.Struct({
    on: Props.Reactive(Schema.String),
    off: Props.Reactive(Schema.String),
  }),
  onToggle: Props.Action,
})(({ pressed, which, one, hints, onToggle }) => (
  <button
    use={[
      partOf({ pressed, hint: which ? hints.on : hints.off, onToggle }),
      Part.make({ ref: one, "data-which": String(which) }),
    ]}
    aria-describedby="own"
    class="mine"
  >
    Toggle
  </button>
))

const Page = Effect.fn("Page")(
  function* () {
    const pressed = yield* UiState.make("pressed", Schema.Boolean, false)
    const which = yield* UiState.make("which", Schema.Boolean, false)
    const on = yield* UiState.make("on", Schema.String, "on")
    const off = yield* UiState.make("off", Schema.String, "off")
    const handle = yield* Handle.make
    const count = yield* UiState.make("count", Schema.Int, 0)

    return {
      pressed: UiState.value(pressed),
      which: UiState.value(which),
      count,
      handle,
      hints: { on: UiState.value(on), off: UiState.value(off) },
      onToggle: [UiState.update(pressed, (now) => !now), UiState.update(count, (now) => now + 1)],
      onWhich: UiState.update(which, (now) => !now),
      onOn: UiState.set(on, "ON"),
      onOff: UiState.set(off, "OFF"),
      onFocus: Handle.focus(handle),
    }
  },
  Effect.map(
    View.of((props) => (
      <main>
        <Toggle
          pressed={props.pressed}
          which={props.which}
          one={props.handle}
          hints={props.hints}
          onToggle={props.onToggle}
        />
        <Toggle
          pressed={true}
          which={true}
          one={props.handle}
          hints={props.hints}
          onToggle={props.onToggle}
        />
        <button onClick={props.onWhich}>Which</button>
        <button onClick={props.onOn}>On</button>
        <button onClick={props.onOff}>Off</button>
        <output aria-label="count">{props.count}</output>
      </main>
    )),
  ),
)

const attribute = (name: string, value: string | null) =>
  Testing.eventually(() => expect(screen.getAllByText("Toggle")[0]?.getAttribute(name)).toBe(value))

const press = Effect.sync(() => fireEvent.click(screen.getAllByText("Toggle")[0] ?? document.body))

describe("a part a view builds from its props", () => {
  it.live("follows them, with what it describes joined and its handlers run once", () =>
    Effect.gen(function* () {
      yield* Testing.mount(Page)
      yield* attribute("aria-pressed", "false")
      yield* attribute("aria-describedby", "own")
      yield* press
      yield* attribute("aria-pressed", "true")
      yield* attribute("aria-describedby", "on own")
      expect(screen.getByLabelText("count").textContent).toBe("1")
      expect(screen.getAllByText("Toggle")[0]?.style.top).toBe("1px")
      yield* press
      yield* Testing.eventually(() => expect(screen.getByLabelText("count").textContent).toBe("4"))
      yield* attribute("aria-pressed", "false")
      yield* attribute("aria-describedby", "own")
      expect(screen.getAllByText("Toggle")[0]?.className).toBe("mine")
    }),
  )

  it.live("follows what it holds, and lets go of what it held", () =>
    Effect.gen(function* () {
      yield* Testing.mount(Page)
      yield* attribute("title", "off")
      yield* Testing.click("button", "Which")
      yield* attribute("title", "on")
      yield* Testing.click("button", "Off")
      yield* Effect.sleep("20 millis")
      yield* attribute("title", "on")
      yield* attribute("data-which", "true")
      yield* Testing.click("button", "On")
      yield* attribute("title", "ON")
      yield* Testing.click("button", "Which")
      yield* attribute("title", "OFF")
    }),
  )

  it.live("is drawn on a server", () =>
    Effect.gen(function* () {
      const html = yield* Server.renderToString(Page, { layer: Renderer.html })

      expect(html).toContain('title="off"')
      expect(html).toContain('aria-describedby="on own"')
    }),
  )
})

const pressed = Ref.makeUnsafe(0)

const Slow = Effect.fn("Slow")(
  function* () {
    const slow = Effect.andThen(
      Ref.update(pressed, (now) => now + 1),
      Effect.sleep("30 millis"),
    )

    return yield* Effect.succeed({ one: Part.make({ onClick: slow }), own: Effect.void })
  },
  Effect.map((props) => (
    <button use={props.one} onClick={props.own}>
      Slow
    </button>
  )),
)

describe("handlers of a part and its element", () => {
  it.live("are one press while they run, as a handler of its own is", () =>
    Effect.gen(function* () {
      yield* Ref.set(pressed, 0)
      yield* Testing.mount(Slow)

      const button = yield* Testing.find("button", "Slow")

      yield* Effect.sync(() => {
        fireEvent.click(button)
        fireEvent.click(button)
      })
      yield* Effect.sleep("20 millis")
      expect(yield* Ref.get(pressed)).toBe(1)
    }),
  )
})
