import { Effect, pipe, Schema, Stream } from "effect"
import { Events, Handle, Reactive, UiState, View } from "spar"
import {
  DialogView,
  Fruit,
  FruitView,
  LoadingView,
  PageView,
  PairView,
  ReportView,
} from "./pages.tsx"

export const fruits: ReadonlyArray<Fruit> = [
  { id: "a", name: "Apple" },
  { id: "b", name: "Bread & butter" },
]

const Report = pipe(
  Effect.fn("Report")(function* () {
    yield* Effect.sleep("5 millis")

    return { lines: 3 }
  }, Effect.map(ReportView)),
  View.pending(LoadingView),
)

const nothing = Effect.succeed({})

const Dialog = pipe(
  Effect.fn("Dialog")(function* () {
    return yield* nothing
  }, Effect.map(DialogView)),
  View.portal,
)

const Row = Effect.fn("Row")(function* ({ fruit }: { readonly fruit: Reactive.Reactive<Fruit> }) {
  yield* nothing

  return { fruit }
}, Effect.map(FruitView))

export const makePage = (all: Reactive.Reactive<ReadonlyArray<Fruit>>) =>
  Effect.fn("Page")(function* () {
    const count = yield* UiState.make("count", Schema.Finite, 2)
    const busy = yield* UiState.make("busy", Schema.Boolean, true)
    const note = yield* UiState.make("note", Schema.String, "")
    const online = yield* Events.online

    yield* Events.onWindow("keydown", [])
    yield* Events.onDocument("click", [])
    yield* Reactive.fromStream(0, Stream.as(Events.fromWindow("resize"), 1))
    yield* Reactive.fromStream(0, Stream.as(Events.fromDocument("keyup"), 1))
    yield* Events.visible
    yield* Events.mediaQuery("(min-width: 600px)")

    return {
      title: "Fruit",
      count,
      busy,
      tone: Reactive.succeed<string | null>("red"),
      note,
      online,
      field: yield* Handle.make,
      fruits: yield* pipe(
        all,
        Reactive.mapBy(
          (fruit: Fruit) => fruit.id,
          Row,
          (fruit) => ({ fruit }),
        ),
      ),
      pairs: yield* pipe(
        all,
        Reactive.mapBy(
          (fruit: Fruit) => fruit.id,
          PairView,
          (fruit) => ({ fruit }),
        ),
      ),
      dialog: yield* View.mount(Dialog, {}),
      report: yield* View.mount(Report, {}),
      onAdd: UiState.update(count, (now) => now + 1),
    }
  }, Effect.map(PageView))
