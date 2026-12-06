import { describe, expect, it, vi } from "@effect/vitest"
import { fireEvent, screen } from "@testing-library/dom"
import { Effect, Schema, pipe } from "effect"
import { Handle, Overlay, Part, UiState, View } from "spar"
import type { Action } from "spar"
import * as Testing from "spar/testing"

type Given = { readonly anchor: Handle.Handle; readonly onClose: Action }

const Beside = pipe(
  Effect.fn("Beside")(
    function* ({ anchor, onClose }: Given) {
      const place = yield* Overlay.position(anchor, "beside")

      yield* Overlay.dismissable({ onDismiss: onClose, anchor })

      return { part: Part.make({ style: place }) }
    },
    Effect.map((props) => <p use={props.part}>Beside</p>),
  ),
  View.portal,
)

const Page = Effect.fn("Page")(
  function* () {
    const anchor = yield* Handle.make
    const lower = yield* UiState.make("lower", Schema.Boolean, true)
    const closed = yield* UiState.make("closed", Schema.Int, 0)
    const closedUpper = yield* UiState.make("closedUpper", Schema.Int, 0)

    return {
      anchor,
      closed,
      closedUpper,
      lower: UiState.value(lower),
      onClose: UiState.update(closed, (now) => now + 1),
      onCloseUpper: UiState.update(closedUpper, (now) => now + 1),
    }
  },
  Effect.map(
    View.of((props) => (
      <main>
        <button ref={props.anchor}>Anchor</button>
        <Beside anchor={props.anchor} onClose={props.onClose} />
        {props.lower ? <Beside anchor={props.anchor} onClose={props.onCloseUpper} /> : null}
        <output aria-label="closed">{props.closed}</output>
        <output aria-label="closed upper">{props.closedUpper}</output>
      </main>
    )),
  ),
)

const boxIs = (x: number, y: number) =>
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue(new DOMRect(x, y, 100, 20))

const placed = (x: number, y: number) =>
  Effect.scoped(
    Effect.gen(function* () {
      const spied = yield* Effect.acquireRelease(
        Effect.sync(() => boxIs(x, y)),
        (spy) => Effect.sync(() => spy.mockRestore()),
      )

      yield* Testing.mount(Page)
      yield* Testing.eventually(() => expect(screen.getAllByText("Beside").length).toBe(2))
      expect(spied).toHaveBeenCalled()

      const { left, right, top, bottom, minWidth, maxHeight } =
        screen.getAllByText("Beside")[0]?.style ?? {}

      return { left, right, top, bottom, minWidth, maxHeight }
    }),
  )

const says = (label: string, text: string) =>
  Testing.eventually(() => expect(screen.getByLabelText(label).textContent).toBe(text))

describe("an overlay beside its anchor", () => {
  it.live("is to the right of it, from its top, when there is room", () =>
    Effect.gen(function* () {
      expect(yield* placed(50, 60)).toMatchObject({
        left: "150px",
        top: "60px",
        maxHeight: `${window.innerHeight - 60 - 8}px`,
        minWidth: "0px",
      })
    }),
  )

  it.live("is to the right and down when there is as much room either way", () =>
    Effect.gen(function* () {
      const x = (window.innerWidth - 100) / 2
      const y = (window.innerHeight - 20) / 2

      expect(yield* placed(x, y)).toMatchObject({ left: `${x + 100}px`, top: `${y}px` })
    }),
  )

  it.live("goes up as soon as there is more room above its bottom than below its top", () =>
    Effect.gen(function* () {
      const y = (window.innerHeight - 20) / 2 + 5

      expect(yield* placed(50, y)).toMatchObject({ bottom: `${window.innerHeight - y - 20}px` })
    }),
  )

  it.live("is to the left of it, and up from its bottom, when there is more room there", () =>
    Effect.gen(function* () {
      const x = window.innerWidth - 150
      const y = window.innerHeight - 40

      expect(yield* placed(x, y)).toMatchObject({
        right: `${window.innerWidth - x}px`,
        bottom: "20px",
        maxHeight: `${y + 20 - 8}px`,
      })
    }),
  )
})

describe("a press in a layer above an overlay", () => {
  it.live("is inside it, and one below it is outside", () =>
    Effect.gen(function* () {
      yield* Testing.mount(Page)
      yield* Testing.eventually(() => expect(screen.getAllByText("Beside").length).toBe(2))

      const [lower, upper] = screen.getAllByText("Beside")

      yield* Effect.sync(() => fireEvent.pointerDown(upper ?? document.body))
      yield* Effect.sleep("20 millis")
      yield* says("closed", "0")
      yield* says("closed upper", "0")
      yield* Effect.sync(() => fireEvent.pointerDown(lower ?? document.body))
      yield* says("closed upper", "1")
      yield* says("closed", "0")
      yield* Effect.sync(() => fireEvent.pointerDown(screen.getByLabelText("closed")))
      yield* says("closed", "1")
      yield* says("closed upper", "2")
    }),
  )
})
