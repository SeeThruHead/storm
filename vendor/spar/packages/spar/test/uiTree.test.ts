import { Reactive, Renderer, Server, UiState, View } from "spar"
import { describe, expect, it } from "@effect/vitest"
import { screen } from "@testing-library/dom"
import { Effect, Fiber, Schema, Stream, SubscriptionRef, pipe } from "effect"
import * as Trees from "../src/internal/uiTrees.ts"
import * as Testing from "spar/testing"
import { BoardView, NoteView, PanelView, TwiceView } from "./tree.tsx"

type Item = { readonly id: string }

const Note = Effect.fn("Note")(function* ({ id }: { readonly id: string }) {
  const text = yield* UiState.make("text", Schema.String, "new")

  return { id, text, onClear: UiState.set(text, "") }
}, Effect.map(NoteView))

const Panel = Effect.fn("Panel")(function* () {
  return { open: yield* UiState.make("open", Schema.Boolean, false) }
}, Effect.map(PanelView))

const makeBoard = (
  items: Reactive.Reactive<ReadonlyArray<Item>>,
  shown: Reactive.Reactive<boolean>,
) =>
  Effect.fn("Board")(function* () {
    return {
      title: yield* UiState.make("title", Schema.String, "Board"),
      always: yield* View.mount(Panel, {}),
      sometimes: yield* pipe(shown, Reactive.when(Panel, {})),
      notes: yield* pipe(
        items,
        Reactive.mapBy(
          (item: Item) => item.id,
          Note,
          (_item, id) => ({ id }),
        ),
      ),
    }
  }, Effect.map(BoardView))

const Twice = Effect.fn("Twice")(function* () {
  const first = yield* UiState.make("same", Schema.String, "one")

  yield* UiState.make("same", Schema.String, "two")

  return { first }
}, Effect.map(TwiceView))

const sorted = (entries: UiState.Snapshot): ReadonlyArray<string> =>
  entries
    .map((entry) => `${entry.path.join(" / ")} . ${entry.name} = ${JSON.stringify(entry.value)}`)
    .toSorted()

const board = Effect.fnUntraced(function* () {
  const items = yield* SubscriptionRef.make<ReadonlyArray<Item>>([{ id: "a" }, { id: "b" }])
  const shown = yield* SubscriptionRef.make(true)

  yield* Testing.mount(makeBoard(Reactive.fromRef(items), Reactive.fromRef(shown)))
  yield* Testing.find("heading", "Board")

  return { items, shown }
})

const ownTree = <A, E, R>(effect: Effect.Effect<A, E, R>): Effect.Effect<A, E, R> =>
  Effect.provideService(effect, Trees.Tree, Trees.makeTree())

const notes = (): ReadonlyArray<string | null> =>
  screen.getAllByRole("status", { name: "Note" }).map((note) => note.textContent)

describe("one tree of all UI state", () => {
  it.live("every piece is there under its component's place, rows by key", () =>
    ownTree(
      Effect.gen(function* () {
        yield* board()

        expect(sorted(yield* Trees.snapshot)).toEqual([
          'Board . title = "Board"',
          'Board / Note[a] . text = "new"',
          'Board / Note[b] . text = "new"',
          "Board / Panel . open = false",
          "Board / Panel#2 . open = false",
        ])
      }),
    ),
  )

  it.live("a value set from outside shows on the screen, and a wrong one is refused", () =>
    ownTree(
      Effect.gen(function* () {
        yield* board()

        expect(yield* Trees.put(["Board"], "title", "Renamed")).toBe(true)
        yield* Testing.find("heading", "Renamed")
        expect(yield* Trees.put(["Board"], "title", 7)).toBe(false)
        expect(yield* Trees.put(["Board"], "missing", "x")).toBe(false)
        expect(yield* Trees.put(["Nowhere"], "title", "x")).toBe(false)
        expect(screen.getByRole("heading").textContent).toBe("Renamed")
      }),
    ),
  )

  it.live("what leaves the screen leaves the tree, and its place is free again", () =>
    ownTree(
      Effect.gen(function* () {
        const { items, shown } = yield* board()

        yield* SubscriptionRef.set(items, [{ id: "b" }])
        yield* SubscriptionRef.set(shown, false)
        yield* Testing.eventually(() => expect(notes()).toHaveLength(1))
        yield* Testing.eventually(() => expect(screen.getAllByText("Panel")).toHaveLength(1))
        expect(sorted(yield* Trees.snapshot)).toEqual([
          'Board . title = "Board"',
          'Board / Note[b] . text = "new"',
          "Board / Panel . open = false",
        ])

        yield* SubscriptionRef.set(shown, true)
        yield* Testing.eventually(() => expect(screen.getAllByText("Panel")).toHaveLength(2))
        expect(sorted(yield* Trees.snapshot)).toContain("Board / Panel#2 . open = false")
      }),
    ),
  )

  it.live("every change is told: added, set and removed", () =>
    ownTree(
      Effect.gen(function* () {
        const seen = yield* Effect.forkScoped(Stream.runCollect(Stream.take(Trees.changes, 8)), {
          startImmediately: true,
        })

        const { items } = yield* board()

        yield* Testing.click("button", "Clear a")
        yield* Testing.eventually(() => expect(notes()).toEqual(["", "new"]))
        yield* Testing.click("button", "Clear a")
        yield* SubscriptionRef.set(items, [])
        yield* Testing.gone("status", "Note")

        const told = (yield* Fiber.join(seen)).map(
          (change) =>
            `${change.kind} ${change.path.at(-1)}.${change.name}=${JSON.stringify(change.value)}`,
        )

        expect(told).toEqual([
          'added Board.title="Board"',
          "added Panel.open=false",
          'added Note[a].text="new"',
          'added Note[b].text="new"',
          "added Panel#2.open=false",
          'set Note[a].text=""',
          'removed Note[a].text=""',
          'removed Note[b].text="new"',
        ])
      }),
    ),
  )

  it.live("a snapshot puts everything back, and waits for what is not on screen yet", () =>
    ownTree(
      Effect.gen(function* () {
        const { items } = yield* board()
        const before = yield* Trees.snapshot

        yield* Testing.click("button", "Clear a")
        yield* Trees.put(["Board"], "title", "Later")
        yield* Testing.find("heading", "Later")
        yield* Trees.restore(before)
        yield* Testing.find("heading", "Board")
        expect(notes()).toEqual(["new", "new"])

        yield* SubscriptionRef.set(items, [{ id: "b" }])
        yield* Testing.eventually(() => expect(notes()).toHaveLength(1))
        yield* Trees.restore([
          { path: ["Board", "Note[a]"], name: "text", value: "kept" },
          { path: ["Board", "Note[b]"], name: "text", value: "seen" },
        ])
        yield* Testing.eventually(() => expect(notes()).toEqual(["seen"]))
        yield* SubscriptionRef.set(items, [{ id: "a" }, { id: "b" }])
        yield* Testing.eventually(() => expect(notes()).toEqual(["kept", "seen"]))

        yield* SubscriptionRef.set(items, [{ id: "b" }])
        yield* Testing.eventually(() => expect(notes()).toHaveLength(1))
        yield* SubscriptionRef.set(items, [{ id: "a" }, { id: "b" }])
        yield* Testing.eventually(() => expect(notes()).toEqual(["new", "seen"]))

        yield* Trees.restore([{ path: ["Board", "Note[c]"], name: "text", value: "old" }])
        yield* Trees.restore([])
        yield* SubscriptionRef.set(items, [{ id: "c" }])
        yield* Testing.eventually(() => expect(notes()).toEqual(["new"]))
      }),
    ),
  )

  it.live("two pieces with one name in a component are told apart by number", () =>
    ownTree(
      Effect.gen(function* () {
        yield* Testing.mount(Twice)
        yield* Testing.findText("one")

        expect(sorted(yield* Trees.snapshot)).toEqual([
          'Twice . same = "one"',
          'Twice . same#2 = "two"',
        ])
      }),
    ),
  )

  it.live("a page drawn on the server keeps its UI state to itself", () =>
    ownTree(
      Effect.gen(function* () {
        const html = yield* Server.renderToString(
          makeBoard(Reactive.succeed([{ id: "a" }]), Reactive.succeed(false)),
          { layer: Renderer.html },
        )

        expect(html).toContain("<h1>Board</h1>")
        expect(yield* Trees.snapshot).toEqual([])
      }),
    ),
  )
})
