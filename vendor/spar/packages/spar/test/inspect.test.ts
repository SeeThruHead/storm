import { Component, Reactive, UiState, View } from "spar"
import type { Element as Drawn } from "spar"
import { describe, expect, it } from "@effect/vitest"
import { Effect, Option, Schema, SubscriptionRef, pipe } from "effect"
import * as Testing from "spar/testing"
import { fragment } from "../src/render/internal/element.ts"
import { allShown } from "../src/render/internal/props.ts"
import {
  Inspecting,
  inspecting,
  mark,
  recovering,
  sourceOf,
  sourced,
} from "../src/render/internal/inspect.ts"
import { Toolbar } from "./components.tsx"
import { BadgeView, badgeProps } from "./made.tsx"
import { NoteView, TwiceView, noteProps } from "./tree.tsx"

class Lost extends Schema.TaggedError<Lost, { readonly brand: unique symbol }>()("Lost", {}) {}

const Pair = ({ left, right }: { readonly left: Drawn; readonly right: Drawn }) =>
  fragment([left, "and", right])

const Sorry = () => fragment(["Sorry"])

const Listed = ({ rows }: { readonly rows: Drawn }) => rows

const Note = Effect.fn("Note")(
  function* ({ id }: { readonly id: string }) {
    const text = yield* UiState.make("text", Schema.String, "new")

    return { id, text, onClear: UiState.set(text, "") }
  },
  Effect.map(Component.seeing(NoteView)),
  Component.using(["Notes", "Router.Router"]),
)

const Twice = Effect.fn("Twice")(
  function* () {
    return { first: yield* UiState.make("same", Schema.String, "one") }
  },
  Effect.map(Component.seeing(TwiceView)),
  Component.using(["Clock"]),
)

const makeBoard = (items: Reactive.Reactive<ReadonlyArray<string>>) =>
  Effect.fn("Board")(function* () {
    return {
      left: yield* View.mount(Twice, {}),
      right: fragment([
        yield* pipe(
          items,
          Reactive.mapBy(
            (id: string) => id,
            Note,
            (_item, id) => ({ id }),
          ),
        ),
        BadgeView({ text: "badge" }),
      ]),
    }
  }, Effect.map(Pair))

const Rows = Effect.fn("Rows")(function* () {
  return {
    rows: yield* pipe(
      Reactive.succeed(["a"]),
      Reactive.mapBy(
        (id: string) => id,
        BadgeView,
        (_item, id) => ({ text: `row ${id}` }),
      ),
    ),
  }
}, Effect.map(Listed))

const shown = (text: string) =>
  Effect.fn("Shown")(function* () {
    return yield* Effect.succeed({ text })
  }, Effect.map(BadgeView))

const inspected = <A, E, R>(use: (inspector: Inspecting) => Effect.Effect<A, E, R>) =>
  Effect.acquireUseRelease(
    Effect.sync(() => {
      const inspector = new Inspecting()

      inspecting.write(Option.some(inspector))

      return inspector
    }),
    use,
    () => Effect.sync(() => inspecting.write(Option.none())),
  )

const idOf = (node: Element | null): number => Number(node?.getAttribute(mark))

const onPage = (): ReadonlySet<number> =>
  new Set([...document.querySelectorAll(`[${mark}]`)].map((node) => idOf(node)))

const calm: "calm" | "loud" = "calm"

const NamedBadge = Effect.fn("NamedBadge")(
  function* () {
    return yield* Effect.succeed({ text: "named badge", tone: calm })
  },
  Effect.map(BadgeView),
  Component.using(["Clock"]),
)

describe("what the inspector knows about a composed component", () => {
  it.live("with a named view at the end: that view's name, and the services it uses", () =>
    inspected(
      Effect.fnUntraced(function* (inspector) {
        yield* Testing.mount(NamedBadge)

        const seen = Option.getOrThrow(inspector.find(idOf(yield* Testing.findText("named badge"))))

        expect([seen.name, seen.placed]).toEqual([
          "BadgeView",
          Option.some({ path: ["NamedBadge"], services: ["Clock"] }),
        ])
      }),
    ),
  )

  it.live("its name, its props with their Schema, and where it is in the tree", () =>
    inspected(
      Effect.fnUntraced(function* (inspector) {
        yield* Testing.mount(Toolbar)

        const button = yield* Testing.find("button", "Sort by")
        const seen = Option.getOrThrow(inspector.find(idOf(button.closest(".dropdown"))))

        expect([seen.name, Object.keys(seen.fields ?? {}), seen.placed]).toEqual([
          "Dropdown",
          ["label", "items", "onPick"],
          Option.some({ path: ["Toolbar", "Dropdown"], services: [] }),
        ])
      }),
    ),
  )
})

describe("what the inspector knows about what is on the page", () => {
  it.live("every view marks its elements and says its name, its props and their Schema", () =>
    inspected(
      Effect.fnUntraced(function* (inspector) {
        const items = yield* SubscriptionRef.make<ReadonlyArray<string>>(["a"])

        yield* Testing.mount(makeBoard(Reactive.fromRef(items)))

        const badge = yield* Testing.findText("badge")
        const seen = Option.getOrThrow(inspector.find(idOf(badge)))

        expect([seen.name, seen.props, seen.fields, seen.placed]).toEqual([
          "BadgeView",
          { text: "badge" },
          badgeProps,
          Option.none(),
        ])
        expect(allShown(badgeProps, seen.props)).toEqual({ text: "badge", tone: null })
      }),
    ),
  )

  it.live("a component also says where it is in the tree and which services it uses", () =>
    inspected(
      Effect.fnUntraced(function* (inspector) {
        const items = yield* SubscriptionRef.make<ReadonlyArray<string>>(["a", "b"])

        yield* Testing.mount(makeBoard(Reactive.fromRef(items)))

        const second = (yield* Testing.find("button", "Clear b")).closest("li")
        const note = Option.getOrThrow(inspector.find(idOf(second)))
        const twice = Option.getOrThrow(inspector.find(idOf(yield* Testing.findText("one"))))

        expect([note.name, note.placed]).toEqual([
          "NoteView",
          Option.some({ path: ["Board", "Note[b]"], services: ["Notes", "Router.Router"] }),
        ])
        expect([twice.name, twice.placed]).toEqual([
          "Twice",
          Option.some({ path: ["Board", "Twice"], services: ["Clock"] }),
        ])
        expect(allShown(noteProps, note.props)).toEqual({
          id: "b",
          text: "new",
          onClear: "action",
        })
        expect(inspector.find(0)).toEqual(Option.none())

        yield* SubscriptionRef.set(items, ["b"])
        yield* Testing.gone("button", "Clear a")
        inspector.keepOnly(onPage())
        expect([...inspector.seen.values()].map((kept) => kept.name).toSorted()).toEqual([
          "BadgeView",
          "NoteView",
          "Twice",
        ])
      }),
    ),
  )

  it.live("a view that is only a list is known but has nothing of its own to mark", () =>
    inspected(
      Effect.fnUntraced(function* (inspector) {
        yield* Testing.mount(Rows)

        const row = yield* Testing.findText("row a")

        expect(Option.getOrThrow(inspector.find(idOf(row))).name).toBe("BadgeView")
        expect([...inspector.seen.values()].map((seen) => seen.name)).toEqual([
          "Rows",
          "BadgeView",
          "BadgeView",
        ])
      }),
    ),
  )

  it.live("a component that recovers from a failure says which, and by which view", () =>
    inspected(
      Effect.fnUntraced(function* (inspector) {
        yield* Testing.mount(
          pipe(
            shown("safe"),
            View.recover(Lost, Sorry),
            View.recover(Schema.Struct({ error: Schema.String }), Sorry),
          ),
        )

        const seen = Option.getOrThrow(inspector.find(idOf(yield* Testing.findText("safe"))))

        expect(seen.recovers).toEqual(["Lost is shown by Sorry", "Schema is shown by Sorry"])
      }),
    ),
  )

  it.live("a reactive value says which store selector it is, or is made from", () =>
    inspected(
      Effect.fnUntraced(function* () {
        const selector = Reactive.succeed(1)
        const derived = Reactive.map(
          Reactive.map(selector, (count) => count + 1),
          String,
        )

        yield* Effect.sync(() => sourced(selector, "shop . count"))
        expect(sourceOf(selector)).toEqual(Option.some("shop . count"))
        expect(sourceOf(derived)).toEqual(Option.some("made from shop . count"))
        expect(sourceOf(Reactive.succeed(2))).toEqual(Option.none())
        expect(sourceOf(Reactive.map(Reactive.succeed(2), String))).toEqual(Option.none())
        expect(sourceOf("shop . count")).toEqual(Option.none())
      }),
    ),
  )

  it("where a value came from is remembered with no inspector too, so a trace can name it", () => {
    const selector = Reactive.succeed(1)

    sourced(selector, "shop . count")
    recovering("Lost", "Listed")
    expect(sourceOf(selector)).toEqual(Option.some("shop . count"))
    expect(sourceOf(Reactive.map(selector, (count) => count + 1))).toEqual(
      Option.some("made from shop . count"),
    )
  })

  it.live("with no inspector nothing is marked", () =>
    Effect.gen(function* () {
      yield* Testing.mount(shown("plain"))
      expect((yield* Testing.findText("plain")).getAttribute(mark)).toBeNull()
      expect(document.querySelector(`[${mark}]`)).toBeNull()
    }),
  )
})
