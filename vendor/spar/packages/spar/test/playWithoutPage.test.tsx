import { describe, expect, it, vi } from "@effect/vitest"
import { fireEvent } from "@testing-library/dom"
import { Effect, Exit, pipe, Schema } from "effect"
import { Events, Handle, Overlay, Reactive, UiState, View } from "spar"
import * as Testing from "spar/testing"
import { ViewScope } from "../src/render/internal/viewScope.ts"

const browserGlobals = [
  "document",
  "window",
  "requestAnimationFrame",
  "cancelAnimationFrame",
  "MutationObserver",
  "Node",
  "Element",
  "Text",
  "Comment",
  "HTMLElement",
  "HTMLInputElement",
  "HTMLSelectElement",
  "SVGElement",
  "Event",
  "KeyboardEvent",
  "MouseEvent",
]

const withoutPage = Effect.acquireRelease(
  Effect.sync(() => browserGlobals.forEach((name) => vi.stubGlobal(name, undefined))),
  () => Effect.sync(() => vi.unstubAllGlobals()),
)

const Hint = pipe(
  Effect.fn("Hint")(
    function* (props: { readonly anchor: Handle.Handle; readonly onDismiss: Overlay.Dismiss }) {
      const place = yield* Overlay.position(props.anchor)

      yield* Overlay.dismissable({ onDismiss: props.onDismiss })

      return { top: place.top }
    },
    Effect.map((props) => (
      <p role="tooltip" style={{ top: props.top }}>
        Saves the draft
      </p>
    )),
  ),
  View.portal,
)

const Ask = pipe(
  Effect.fn("Ask")(
    function* (props: { readonly onDismiss: Overlay.Dismiss }) {
      const answer = yield* Handle.make

      yield* Overlay.modal({ onDismiss: props.onDismiss, initialFocus: answer })

      return { answer }
    },
    Effect.map((props) => (
      <div role="dialog" aria-label="Rename">
        <input aria-label="New name" ref={props.answer} />
        <button>Done</button>
      </div>
    )),
  ),
  View.portal,
)

const Shortcuts = Effect.fn("Shortcuts")(
  function* () {
    const heard = yield* UiState.make("heard", Schema.String, "nothing")

    yield* Events.onWindow("keydown", (event) =>
      event.key === "k" ? UiState.update(heard, (now) => `${now}, window k`) : [],
    )
    yield* Events.onDocument("keydown", (event) =>
      event.key === "k" ? UiState.update(heard, (now) => `${now}, document k`) : [],
    )

    return { heard: UiState.value(heard) }
  },
  Effect.map(
    View.of((props) => (
      <main>
        <button>Somewhere</button>
        <p>{props.heard}</p>
      </main>
    )),
  ),
)

const Form = Effect.fn("Form")(
  function* () {
    const subscribed = yield* UiState.make("subscribed", Schema.Boolean, true)
    const size = yield* UiState.make("size", Schema.String, "large")
    const hinting = yield* UiState.make("hinting", Schema.Boolean, false)
    const asking = yield* UiState.make("asking", Schema.Boolean, false)
    const anchor = yield* Handle.make

    return {
      subscribed: UiState.value(subscribed),
      size: UiState.value(size),
      hinting: UiState.value(hinting),
      asking: UiState.value(asking),
      anchor,
      flip: UiState.update(subscribed, (now) => !now),
      hint: UiState.set(hinting, true),
      unhint: UiState.set(hinting, false),
      ask: UiState.set(asking, true),
      unask: UiState.set(asking, false),
      said: Reactive.map(UiState.value(size), (now) => `Size ${now}`),
    }
  },
  Effect.map(
    View.of((props) => (
      <main>
        <input
          type="checkbox"
          aria-label="Subscribed"
          checked={props.subscribed}
          onChange={props.flip}
        />
        <select aria-label="Size" value={props.size}>
          <option value="small">Small</option>
          <option value="large">Large</option>
        </select>
        <p>{props.said}</p>
        <button ref={props.anchor} onFocus={props.hint}>
          Save
        </button>
        <button onClick={props.ask}>Rename</button>
        {props.hinting ? <Hint anchor={props.anchor} onDismiss={props.unhint} /> : null}
        {props.asking ? <Ask onDismiss={props.unask} /> : null}
      </main>
    )),
  ),
)

describe("a Play test where there is no page around the test", () => {
  it.effect("draws inputs and selects with the values they are bound to", () =>
    Effect.gen(function* () {
      yield* withoutPage

      const play = yield* Testing.play(Form)
      const box = yield* play.find("checkbox", "Subscribed")
      const size = yield* play.find("combobox", "Size")

      expect([Reflect.get(box, "checked"), Reflect.get(size, "value")]).toEqual([true, "large"])

      yield* play.click("checkbox", "Subscribed")
      expect(Reflect.get(yield* play.find("checkbox", "Subscribed"), "checked")).toBe(false)
      expect(yield* play.has("Size large")).toBe(true)
    }).pipe(Effect.scoped),
  )

  it.effect("shows an overlay placed by its anchor, and Escape takes it away", () =>
    Effect.gen(function* () {
      yield* withoutPage

      const play = yield* Testing.play(Form)
      const save = yield* play.find("button", "Save")

      yield* Effect.sync(() => fireEvent.focus(save))
      expect((yield* play.find("tooltip")).textContent).toBe("Saves the draft")

      yield* play.press("Escape")
      expect(yield* play.has("Saves the draft")).toBe(false)
    }).pipe(Effect.scoped),
  )

  it.effect("opens a modal with focus inside it, and Escape closes it", () =>
    Effect.gen(function* () {
      yield* withoutPage

      const play = yield* Testing.play(Form)

      yield* play.click("button", "Rename")

      const field = yield* play.find("textbox", "New name")

      expect(field.ownerDocument.activeElement).toBe(field)

      const done = yield* play.find("button", "Done")

      yield* Effect.sync(() => done.focus())
      yield* play.press("Tab")
      expect(field.ownerDocument.activeElement).toBe(field)

      yield* play.press("Escape")
      expect(yield* play.has("New name")).toBe(false)
    }).pipe(Effect.scoped),
  )

  it.effect("hears keys on the play page's own window and document", () =>
    Effect.gen(function* () {
      yield* withoutPage

      const play = yield* Testing.play(Shortcuts)
      const somewhere = yield* play.find("button", "Somewhere")

      yield* Effect.sync(() => somewhere.focus())
      yield* play.press("k")
      expect(yield* play.has("nothing, document k, window k")).toBe(true)
    }).pipe(Effect.scoped),
  )

  it.effect("listens to nothing, and does not fail, when it runs outside any drawn page", () =>
    Effect.gen(function* () {
      yield* withoutPage

      const scope = yield* Effect.scope
      const listening = yield* Effect.exit(
        Effect.andThen(Events.onWindow("keydown", []), Events.onDocument("keyup", [])).pipe(
          Effect.provideService(ViewScope, { parent: undefined, label: "Lone", at: "", scope }),
        ),
      )

      expect(Exit.isSuccess(listening)).toBe(true)
    }).pipe(Effect.scoped),
  )

  it.effect("fails with what stopped the page, rather than showing an empty one", () =>
    Effect.gen(function* () {
      const Broken = Effect.fn("Broken")(
        function* () {
          return yield* Effect.die(new Error("the page could not start"))
        },
        Effect.map(() => <p>Never</p>),
      )
      const play = yield* Effect.exit(Testing.play(Broken))

      expect(Exit.isFailure(play) && String(play.cause)).toContain("the page could not start")
    }).pipe(Effect.scoped),
  )
})
