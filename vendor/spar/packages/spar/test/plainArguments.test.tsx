import { describe, expect, it } from "@effect/vitest"
import { screen } from "@testing-library/dom"
import { Effect, Schema } from "effect"
import { Part, Props, Reactive, UiState } from "spar"
import type { Action } from "spar"
import * as Testing from "spar/testing"

const said = (on: boolean, words: string): string => (on ? words : "off")

const pressed = (on: boolean, onToggle: Action): Part.Part =>
  Part.make({ "aria-pressed": on, onClick: onToggle })

const counted = (kept: UiState.UiState<number>) => UiState.update(kept, (now) => now + 1)

const Switch = Props.view({
  on: Schema.Boolean,
  words: Schema.NonEmptyString.check(Schema.isMaxLength(9)),
  kept: Props.State(Schema.Int),
  onToggle: Props.Action,
})(({ on, words, kept, onToggle }) => (
  <p>
    <button use={pressed(on, onToggle)}>{said(on, words)}</button>
    <button onClick={counted(kept)}>count</button>
  </p>
))

const Whole = Props.view({ on: Schema.Boolean, words: Schema.String })((props) => (
  <output aria-label="whole">{said(props.on, props.words)}</output>
))

const Page = Effect.fn("Page")(
  function* () {
    const on = yield* UiState.make("on", Schema.Boolean, false)
    const kept = yield* UiState.make("kept", Schema.Int, 0)
    const wide: { readonly on: Reactive.Reactive<boolean> } = { on }

    return { wide: wide.on, kept, onToggle: UiState.update(on, (now) => !now) }
  },
  Effect.map((props) => (
    <main>
      <Switch on={props.wide} words="on" kept={props.kept} onToggle={props.onToggle} />
      <Whole on={props.wide} words="on" />
      <output aria-label="kept">{props.kept}</output>
    </main>
  )),
)

describe("a view whose Schema says a prop is plain", () => {
  it.live("gives its value to a call, though it was given a handle, and keeps state a handle", () =>
    Effect.gen(function* () {
      yield* Testing.mount(Page)

      const toggle = yield* Testing.find("button", "off")

      yield* Testing.click("button", "off")
      yield* Testing.find("button", "on")
      expect(toggle.getAttribute("aria-pressed")).toBe("true")
      expect(screen.getByLabelText("whole").textContent).toBe("on")
      yield* Testing.click("button", "count")
      yield* Testing.eventually(() => expect(screen.getByLabelText("kept").textContent).toBe("1"))
    }),
  )
})
