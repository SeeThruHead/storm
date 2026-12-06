import { describe, expect, it } from "@effect/vitest"
import { screen } from "@testing-library/dom"
import { Effect, Schema } from "effect"
import { Reactive, UiState, View } from "spar"
import type { Action } from "spar"
import * as Testing from "spar/testing"

const Both = Effect.fn("Both")(
  function* ({ name, onDone }: { readonly name: string; readonly onDone: Action }) {
    const count = yield* UiState.make("count", Schema.Int, 0)

    return { name, onPress: [UiState.update(count, (now) => now + 1), onDone] }
  },
  Effect.map((props) => <button onClick={props.onPress}>{props.name}</button>),
)

const Press = ({ name, onPress }: { readonly name: string; readonly onPress: Action }) => (
  <button onClick={onPress}>{name}</button>
)

const Page = Effect.fn("Page")(
  function* () {
    const done = yield* UiState.make("done", Schema.String, "")
    const flipped = yield* UiState.make("flipped", Schema.Boolean, false)
    const said = (text: string) => UiState.update(done, (now) => `${now}${text}`)

    return {
      done,
      flipped: UiState.value(flipped),
      rows: ["a", "b"].map((name) => ({ name, onDone: said(name) })),
      onYes: said("y"),
      onNo: said("n"),
      onFlip: UiState.update(flipped, (now) => !now),
      onEither: Reactive.map(flipped, (now) => said(now ? "2" : "1")),
    }
  },
  Effect.map(
    View.of((props) => (
      <main>
        {props.rows.map((row) => (
          <Both key={row.name} name={row.name} onDone={row.onDone} />
        ))}
        <Press name="chosen" onPress={props.flipped ? props.onNo : props.onYes} />
        <Press name="followed" onPress={props.onEither} />
        <Both name="both" onDone={props.flipped ? props.onNo : props.onYes} />
        <button onClick={props.onFlip}>flip</button>
        <output aria-label="Done">{props.done}</output>
      </main>
    )),
  ),
)

const says = (text: string) =>
  Testing.eventually(() => expect(screen.getByLabelText("Done").textContent).toBe(text))

describe("an action a view gives a component", () => {
  it.live("can be put in a list by the component, from a row or not, and is the present one", () =>
    Effect.gen(function* () {
      yield* Testing.mount(Page)
      yield* Testing.click("button", "a")
      yield* says("a")
      yield* Testing.click("button", "b")
      yield* Testing.click("button", "chosen")
      yield* Testing.click("button", "followed")
      yield* Testing.click("button", "both")
      yield* says("aby1y")
      yield* Testing.click("button", "flip")
      yield* Testing.click("button", "chosen")
      yield* Testing.click("button", "followed")
      yield* Testing.click("button", "both")
      yield* says("aby1yn2n")
    }),
  )
})
