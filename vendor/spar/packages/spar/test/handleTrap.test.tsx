import { describe, expect, it } from "@effect/vitest"
import { fireEvent, screen } from "@testing-library/dom"
import { Effect, Schema } from "effect"
import { Handle, Reactive, UiState, View } from "spar"
import * as Testing from "spar/testing"

type Inside = "tabbable" | "autofocus" | "focusable" | "nothing" | "numbered"

const Trapped = (content: Inside, initially = true) =>
  Effect.fn("Trapped")(
    function* () {
      const root = yield* Handle.make
      const active = yield* UiState.make("active", Schema.Boolean, initially)

      yield* Handle.trapFocus(root, UiState.value(active))

      return { root, inside: content, onToggle: UiState.update(active, (now) => !now) }
    },
    Effect.map(
      View.of(({ root, inside, onToggle }) => (
        <main>
          <button onClick={onToggle}>Toggle</button>
          {inside === "numbered" ? (
            <section ref={root} aria-label="Trap" tabIndex={0}>
              <p>Nothing to focus</p>
            </section>
          ) : (
            <section ref={root} aria-label="Trap">
              {inside === "tabbable" ? (
                <div>
                  <a href="#one">One</a>
                  <button>Two</button>
                </div>
              ) : null}
              {inside === "autofocus" ? (
                <div>
                  <button>Plain</button>
                  <button data-autofocus="">Marked</button>
                </div>
              ) : null}
              {inside === "focusable" ? <span tabIndex={-1}>Reachable</span> : null}
              {inside === "nothing" ? <p>Nothing to focus</p> : null}
            </section>
          )}
        </main>
      )),
    ),
  )

const Fixed = Effect.fn("Fixed")(
  function* () {
    const root = yield* Handle.make

    yield* Handle.trapFocus(root, Reactive.succeed(true))

    return { root }
  },
  Effect.map(
    View.of(({ root }) => (
      <section ref={root} aria-label="Trap">
        <button>First</button>
        <button>Last</button>
      </section>
    )),
  ),
)

const focused = () => document.activeElement?.textContent ?? ""

const label = () => document.activeElement?.getAttribute("aria-label")

describe("a handle that traps focus", () => {
  it.live("traps from the start with a fixed active value that never changes", () =>
    Effect.gen(function* () {
      yield* Testing.mount(Fixed)
      yield* Testing.eventually(() => expect(focused()).toBe("First"))
      yield* Effect.sync(() => fireEvent.keyDown(screen.getByText("Last"), { key: "Tab" }))
      expect(focused()).toBe("First")
    }),
  )

  it.live("focuses the first tabbable inside and keeps Tab inside", () =>
    Effect.gen(function* () {
      yield* Testing.mount(Trapped("tabbable"))
      yield* Testing.eventually(() => expect(focused()).toBe("One"))
      yield* Effect.sync(() => fireEvent.keyDown(screen.getByText("Two"), { key: "Tab" }))
      expect(focused()).toBe("One")
    }),
  )

  it.live("prefers data-autofocus, then any focusable, then itself", () =>
    Effect.gen(function* () {
      yield* Effect.scoped(
        Effect.andThen(
          Testing.mount(Trapped("autofocus")),
          Testing.eventually(() => expect(focused()).toBe("Marked")),
        ),
      )
      yield* Effect.scoped(
        Effect.andThen(
          Testing.mount(Trapped("focusable")),
          Testing.eventually(() => expect(focused()).toBe("Reachable")),
        ),
      )
      yield* Effect.scoped(
        Effect.andThen(
          Testing.mount(Trapped("nothing")),
          Testing.eventually(() => {
            expect(label()).toBe("Trap")
            expect(screen.getByLabelText("Trap").tabIndex).toBe(-1)
          }),
        ),
      )
      yield* Effect.scoped(
        Effect.andThen(
          Testing.mount(Trapped("numbered")),
          Testing.eventually(() => {
            expect(label()).toBe("Trap")
            expect(screen.getByLabelText("Trap").tabIndex).toBe(0)
          }),
        ),
      )
    }),
  )

  it.live("waits until it is on, and leaves focus alone that is already inside", () =>
    Effect.gen(function* () {
      yield* Testing.mount(Trapped("tabbable", false))
      yield* Testing.find("button", "Two")
      yield* Effect.sync(() => screen.getByText("Two").focus())
      yield* Testing.click("button", "Toggle")
      yield* Effect.sleep("20 millis")
      expect(focused()).toBe("Two")
      yield* Effect.sync(() => fireEvent.keyDown(screen.getByText("Two"), { key: "Tab" }))
      expect(focused()).toBe("One")

      yield* Testing.click("button", "Toggle")
      yield* Testing.eventually(() => {
        const two = screen.getByText("Two")

        two.focus()
        expect(fireEvent.keyDown(two, { key: "Tab" })).toBe(true)
      })
    }),
  )
})
