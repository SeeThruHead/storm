import { describe, expect, it } from "@effect/vitest"
import { fireEvent } from "@testing-library/dom"
import { Effect, Ref, Schedule, Schema } from "effect"
import { Handle, Props, Show, UiState, View, compose } from "spar"
import { find, mount } from "spar/testing"

const PaneView = View.make(
  "PaneView",
  {
    open: Props.State(Schema.Boolean),
    pane: Props.Handle,
    onHide: Props.Action,
    onShow: Props.Action,
  },
  (props) => (
    <section aria-label="Panes">
      <button onClick={props.onHide}>Hide</button>
      <button onClick={props.onShow}>Show</button>
      <Show when={props.open}>
        <div ref={props.pane} aria-label="Pane" />
      </Show>
    </section>
  ),
)

const panes = (seen: Ref.Ref<ReadonlyArray<string>>) =>
  compose(
    Effect.fnUntraced(function* () {
      const open = yield* UiState.make("open", Schema.Boolean, true)
      const pane = yield* Handle.make

      yield* Handle.whileAttached(pane, (node) =>
        Effect.acquireRelease(
          Ref.update(seen, (all) => [...all, `attached ${node.getAttribute("aria-label")}`]),
          () => Ref.update(seen, (all) => [...all, "released"]),
        ),
      )

      return { open, pane, onHide: UiState.set(open, false), onShow: UiState.set(open, true) }
    }),
  )(PaneView)

const click = (name: string) =>
  Effect.flatMap(find("button", name), (button) => Effect.sync(() => fireEvent.click(button)))

const becomes = (seen: Ref.Ref<ReadonlyArray<string>>, expected: ReadonlyArray<string>) =>
  Ref.get(seen).pipe(
    Effect.repeat({
      until: (now) => JSON.stringify(now) === JSON.stringify(expected),
      schedule: Schedule.spaced("5 millis"),
    }),
    Effect.timeoutOrElse({ duration: "1 second", orElse: () => Ref.get(seen) }),
    Effect.flatMap((now) => Effect.sync(() => expect(now).toEqual(expected))),
  )

describe("while attached", () => {
  it.live("runs once for each node the handle is attached to, and closes its scope when the node leaves", () =>
    Effect.gen(function* () {
      const seen = yield* Ref.make<ReadonlyArray<string>>([])
      yield* mount(panes(seen))

      yield* becomes(seen, ["attached Pane"])
      yield* click("Hide")
      yield* becomes(seen, ["attached Pane", "released"])
      yield* click("Show")
      yield* becomes(seen, ["attached Pane", "released", "attached Pane"])
    }),
  )
})
