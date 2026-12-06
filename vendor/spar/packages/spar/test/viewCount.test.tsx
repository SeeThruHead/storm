import { describe, expect, it } from "@effect/vitest"
import { screen } from "@testing-library/dom"
import { Effect, Schema } from "effect"
import { Reactive, UiState, View } from "spar"
import type { Element } from "spar"
import * as Testing from "spar/testing"
import { fragment, intrinsic, keyed } from "../src/render/internal/element.ts"
import { succeed } from "../src/render/internal/reactive.ts"

const Group = Effect.fn("Group")(
  ({ children }: { readonly children: Element }) =>
    Effect.succeed({ children, count: Reactive.map(View.count(children), String) }),
  Effect.map((props) => (
    <div>
      <output aria-label="Count">{props.count}</output>
      {props.children}
    </div>
  )),
)

const Page = View.of(
  (props: { readonly items: ReadonlyArray<string>; readonly more: ReadonlyArray<string> }) => (
    <main>
      <Group>
        <>
          <span>first</span>
          {props.items.map((item) => (
            <i key={item}>{item}</i>
          ))}
          {props.more.map((item) => (
            <b key={item}>{item}</b>
          ))}
          {null}
          {false}
          text
        </>
      </Group>
    </main>
  ),
)

const Lists = Effect.fn("Lists")(
  function* () {
    const items = yield* UiState.make("items", Schema.Array(Schema.String), ["a", "b"])

    return {
      items: UiState.value(items),
      more: ["x"],
      add: UiState.update(items, (all) => [...all, `${all.length}`]),
      drop: UiState.set(items, []),
    }
  },
  Effect.map((props) => (
    <section>
      <button onClick={props.add}>Add</button>
      <button onClick={props.drop}>Drop</button>
      <Page items={props.items} more={props.more} />
    </section>
  )),
)

const Single = Effect.fn("Single")(
  () => Effect.succeed({}),
  Effect.map(() => (
    <Group>
      <span>only</span>
    </Group>
  )),
)

const says = (text: string) =>
  Testing.eventually(() => expect(screen.getByLabelText("Count").textContent).toBe(text))

describe("View.count", () => {
  it.live("counts top-level children, following a keyed list as its rows change", () =>
    Effect.gen(function* () {
      yield* Testing.mount(Lists)

      yield* says("5")
      yield* Testing.click("button", "Add")
      yield* says("6")
      yield* Testing.click("button", "Drop")
      yield* says("3")
    }),
  )

  it.effect("reads the count now: fixed children plus each keyed list's rows", () =>
    Effect.gen(function* () {
      const rows = keyed({
        kind: "drawn",
        items: succeed(["a", "b"]),
        key: (item: string) => item,
        draw: () => intrinsic("i", {}),
      })

      expect(yield* View.count(fragment([intrinsic("span", {}), rows, "text", null])).get).toBe(4)
      expect(yield* View.count(fragment([rows, [rows]])).get).toBe(4)
      expect(yield* View.count(intrinsic("span", {})).get).toBe(1)
    }),
  )

  it.live("counts one element as one, with nothing to follow", () =>
    Effect.gen(function* () {
      yield* Testing.mount(Single)

      yield* says("1")
    }),
  )
})
