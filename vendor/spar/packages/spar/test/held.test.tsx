import { describe, expect, it } from "@effect/vitest"
import { screen } from "@testing-library/dom"
import { Effect, Option, Ref, Schema } from "effect"
import { Held, Reactive, Timeline, UiState, View } from "spar"
import * as Testing from "spar/testing"

type Given = Held.Given<number> | null

const Counter = Effect.fn("Counter")(
  function* ({ name, given }: { readonly name: string; readonly given: Given }) {
    const held = yield* Held.make("count", Schema.Int, 1, given)

    return {
      name,
      count: held.value,
      onFive: held.ask(5, "press"),
      onMore: held.askWith((now) => now + 1, "key"),
    }
  },
  Effect.map(
    View.of((props) => (
      <section aria-label={props.name}>
        <output aria-label={`${props.name} count`}>{props.count}</output>
        <button onClick={props.onFive}>{`${props.name} five`}</button>
        <button onClick={props.onMore}>{`${props.name} more`}</button>
      </section>
    )),
  ),
)

const Page = Effect.fn("Page")(
  function* () {
    const held = yield* UiState.make("held", Schema.Int, 1)
    const asked = yield* UiState.make("asked", Schema.String, "")
    const given = {
      value: held,
      onAsk: (next: number, reason: Held.Reason) => [
        UiState.update(asked, (now) => `${now}${next} ${reason}, `),
        next > 4 ? [] : UiState.set(held, next),
      ],
    }

    return { given, asked, doubled: Reactive.map(held, (now) => now * 2) }
  },
  Effect.map((props) => (
    <main>
      <Counter name="own" given={null} />
      <Counter name="lent" given={props.given} />
      <output aria-label="asked">{props.asked}</output>
      <output aria-label="doubled">{props.doubled}</output>
    </main>
  )),
)

const says = (label: string, text: string) =>
  Testing.eventually(() => expect(screen.getByLabelText(label).textContent).toBe(text))

describe("state an app gives", () => {
  it("has a Schema, so that a component can take it as a prop", () => {
    const isGiven = Schema.is(Held.Given(Schema.Int))

    expect(isGiven({ value: Reactive.succeed(1), onAsk: () => [] })).toBe(true)
    expect([{ value: 1 }, { onAsk: () => [] }, null, 1].map((each) => isGiven(each))).toEqual([
      false,
      false,
      false,
      false,
    ])
  })
})

const Words = Effect.fn("Words")(
  function* ({ name, given }: { readonly name: string; readonly given: Held.GivenText | null }) {
    const held = yield* Held.makeText("words", "a", given)

    return { name, text: held.text, onMore: held.askWith((now) => `${now}b`, "type") }
  },
  Effect.map(
    View.of((props) => (
      <section>
        <input aria-label={props.name} value={props.text} />
        <button onClick={props.onMore}>{`${props.name} more`}</button>
      </section>
    )),
  ),
)

const Writing = Effect.fn("Writing")(
  function* () {
    const held = yield* UiState.make("held", Schema.String, "x")

    return { given: { value: held, onAsk: (next: string) => UiState.set(held, `${next}!`) } }
  },
  Effect.map((props) => (
    <main>
      <Words name="own" given={null} />
      <Words name="lent" given={props.given} />
    </main>
  )),
)

describe("text that is a component's own, or its app's", () => {
  it.live("is bound to an input, and is asked of the app when it is the app's", () =>
    Effect.gen(function* () {
      yield* Testing.mount(Writing)
      yield* Testing.click("button", "own more")
      yield* Testing.click("button", "lent more")
      yield* Testing.eventually(() => {
        expect(screen.getByLabelText("own")).toHaveProperty("value", "ab")
        expect(screen.getByLabelText("lent")).toHaveProperty("value", "xb!")
      })
    }),
  )
})

const Drafted = Effect.fn("Drafted")(
  function* () {
    const draft = yield* UiState.make("draft", Schema.NullOr(Schema.String), null)
    const kept = yield* UiState.make("kept", Schema.String, "kept")

    return {
      text: yield* Held.drafted(draft, kept),
      onType: (typed: string) => UiState.set(draft, typed),
      onDrop: UiState.set(draft, null),
      onKeep: UiState.set(kept, "other"),
    }
  },
  Effect.map(
    View.of((props) => (
      <main>
        <input
          aria-label="drafted"
          value={props.text}
          onInput={(event) => props.onType(event.currentTarget.value)}
        />
        <button onClick={props.onKeep}>Keep</button>
        <button onClick={props.onDrop}>Drop</button>
      </main>
    )),
  ),
)

describe("text that is a draft, until there is none", () => {
  it.live("shows what is typed over what is kept, and what is kept after", () =>
    Effect.gen(function* () {
      yield* Testing.mount(Drafted)

      const input = yield* Testing.find("textbox", "drafted")
      const shows = (text: string) =>
        Testing.eventually(() => expect(input).toHaveProperty("value", text))

      yield* shows("kept")
      yield* Testing.fill("textbox", "drafted", "")
      yield* shows("")
      yield* Testing.fill("textbox", "drafted", "typed")
      yield* Testing.click("button", "Keep")
      yield* shows("typed")
      yield* Testing.click("button", "Drop")
      yield* shows("other")
    }),
  )
})

describe("why another value was asked for", () => {
  it("is one of these", () => {
    expect(Held.Reason.literals).toEqual([
      "press",
      "choose",
      "key",
      "escape",
      "outside",
      "focus",
      "hover",
      "type",
    ])
  })
})

describe("state that is a component's own, or its app's", () => {
  it.live("is its own when none is given, and is asked of the app when it is", () =>
    Effect.gen(function* () {
      yield* Testing.mount(Page)
      yield* Testing.click("button", "own five")
      yield* says("own count", "5")
      yield* Testing.click("button", "own more")
      yield* says("own count", "6")
      yield* Testing.click("button", "lent more")
      yield* says("lent count", "2")
      yield* says("doubled", "4")
      yield* Testing.click("button", "lent five")
      yield* says("asked", "2 key, 5 press, ")
      yield* says("lent count", "2")
    }),
  )

  it.live("puts in the log what was asked, why, and whether it was taken", () =>
    Effect.gen(function* () {
      const noted = yield* Ref.make<ReadonlyArray<Timeline.Noted>>([])

      yield* Testing.mount(Page).pipe(
        Effect.provideService(
          Timeline.Recorder,
          Option.some((each: Timeline.Noted) => Ref.update(noted, (all) => [...all, each])),
        ),
      )
      yield* Testing.click("button", "lent more")
      yield* says("lent count", "2")
      yield* Testing.click("button", "lent five")
      yield* says("asked", "2 key, 5 press, ")
      yield* Testing.click("button", "own five")
      yield* says("own count", "5")
      yield* Testing.click("button", "own more")
      yield* says("own count", "6")
      yield* Effect.sleep("20 millis")

      const all = yield* Ref.get(noted)

      expect(
        all
          .filter(({ kind }) => kind === "asked")
          .map(({ name, detail, why }) => [name, why, detail]),
      ).toEqual([
        ["Page / Counter . count", "key", { to: 2, taken: true }],
        ["Page / Counter . count", "press", { to: 5, taken: false }],
      ])
      expect(
        all
          .filter(({ kind, name }) => kind === "ui" && name.endsWith(". count"))
          .map(({ detail, why }) => [why, detail]),
      ).toEqual([
        ["press", 5],
        ["key", 6],
      ])
      expect(
        all.filter(({ name }) => name.endsWith(". held")).map((each) => "why" in each),
      ).toEqual([false])
    }),
  )
})
