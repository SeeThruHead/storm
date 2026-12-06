import {
  Context,
  Effect,
  Layer,
  Match,
  Queue,
  Schedule,
  Schema,
  Stream,
  SubscriptionRef,
} from "effect"
import { Atom, AtomRegistry } from "effect/reactivity"
import { Reactive, View, mount } from "spar/render"

const counting = Effect.gen(function* () {
  const count = yield* SubscriptionRef.make(0)

  return {
    count: Reactive.fromRef(count),
    onAdd: SubscriptionRef.update(count, (n) => n + 1),
  }
})

export const RefCounter = Effect.fn("RefCounter")(
  () => counting,
  Effect.map((props) => (
    <section aria-label="Counter">
      <output>{props.count}</output>
      <button onClick={props.onAdd}>Add 1</button>
    </section>
  )),
)

const LabelledView = (props: {
  readonly label: string
  readonly count: Reactive.Reactive<number>
  readonly onAdd: Effect.Effect<void>
}) => (
  <section aria-label={props.label}>
    <output>{props.count}</output>
    <button onClick={props.onAdd}>Add to {props.label}</button>
  </section>
)

export const Labelled = Effect.fn("Labelled")(function* (props: {
  readonly label: string
  readonly start: number
}) {
  const count = yield* SubscriptionRef.make(props.start)

  return {
    label: props.label,
    count: Reactive.fromRef(count),
    onAdd: SubscriptionRef.update(count, (n) => n + 1),
  }
}, Effect.map(LabelledView))

export const Fruit = Effect.fn("Fruit")(() =>
  Effect.sync(() => (
    <main>
      <Labelled label="apples" start={1} />
      <Labelled label="pears" start={5} />
    </main>
  )),
)

const Message = Schema.TaggedUnion({ Added: {}, Reset: {} })

type Message = typeof Message.Type

const update = (count: number, message: Message): number =>
  Match.valueTags(message, { Added: () => count + 1, Reset: () => 0 })

const reducing = Effect.gen(function* () {
  const messages = yield* Queue.unbounded<Message>()
  const count = yield* Reactive.fromStream(
    0,
    Stream.fromQueue(messages).pipe(Stream.scan(() => 0, update)),
  )

  return {
    count,
    onAdd: Effect.asVoid(Queue.offer(messages, Message.cases.Added.make({}))),
    onReset: Effect.asVoid(Queue.offer(messages, Message.cases.Reset.make({}))),
  }
})

export const ReducerCounter = Effect.fn("ReducerCounter")(
  () => reducing,
  Effect.map((props) => (
    <section aria-label="Counter">
      <output>{props.count}</output>
      <button onClick={props.onAdd}>Add 1</button>
      <button onClick={props.onReset}>Reset</button>
    </section>
  )),
)

const countAtom = Atom.make(0)

const following = Effect.gen(function* () {
  const registry = yield* AtomRegistry.AtomRegistry

  return {
    count: yield* Reactive.fromAtom(countAtom),
    onAdd: Effect.sync(() => registry.update(countAtom, (n) => n + 1)),
  }
})

export const AtomCounter = Effect.fn("AtomCounter")(
  () => following,
  Effect.map((props) => (
    <section aria-label="Counter">
      <output>{props.count}</output>
      <button onClick={props.onAdd}>Add 1</button>
    </section>
  )),
)

export class Counts extends Context.Service<
  Counts,
  { readonly count: SubscriptionRef.SubscriptionRef<number>; readonly add: Effect.Effect<void> }
>()("guide/Counts") {
  static readonly layer = Layer.effect(
    Counts,
    Effect.gen(function* () {
      const count = yield* SubscriptionRef.make(0)

      return Counts.of({ count, add: SubscriptionRef.update(count, (n) => n + 1) })
    }),
  )
}

const Total = Effect.fn("Total")(
  () => Counts,
  Effect.map((counts) => <output>{Reactive.fromRef(counts.count)}</output>),
)

const Add = Effect.fn("Add")(
  () => Counts,
  Effect.map((counts) => <button onClick={counts.add}>Add 1</button>),
)

export const Page = Effect.fn("Page")(() =>
  Effect.sync(() => (
    <main>
      <Total />
      <article>
        <Add />
      </article>
    </main>
  )),
)

const OwnPage = View.provide(Counts.layer)(Page)

export const TwoPages = Effect.fn("TwoPages")(() =>
  Effect.sync(() => (
    <div>
      <OwnPage />
      <OwnPage />
    </div>
  )),
)

export class Offline extends Schema.TaggedError<Offline, { readonly brand: unique symbol }>()(
  "Offline",
  {},
) {}

export class Weather extends Context.Service<
  Weather,
  { readonly now: Effect.Effect<number, Offline> }
>()("guide/Weather") {}

const reading = Effect.flatMap(Weather, (weather) =>
  Effect.map(weather.now, (degrees) => `${degrees} degrees`),
)

export const Fetched = Effect.fn("Fetched")(
  () => reading,
  Effect.map((text) => <output>{text}</output>),
)

export const FetchedOrOffline = Effect.fn("FetchedOrOffline")(
  Fetched,
  Effect.catchTag("Offline", () => Effect.sync(() => <p>You are offline</p>)),
)

const polling = Reactive.fromStream(
  "",
  Stream.fromEffectSchedule(
    Effect.catchTag(reading, "Offline", () => Effect.succeed("offline")),
    Schedule.spaced("10 seconds"),
  ),
)

export const Polled = Effect.fn("Polled")(
  () => polling,
  Effect.map((text) => <output>{text}</output>),
)

export const Search = Effect.fn("Search")(
  function* (props: { readonly find: (text: string) => Effect.Effect<string> }) {
    const typed = yield* SubscriptionRef.make("")
    const found = yield* Reactive.fromStream(
      "",
      SubscriptionRef.changes(typed).pipe(
        Stream.debounce("50 millis"),
        Stream.switchMap((text) => Stream.fromEffect(props.find(text))),
      ),
    )

    return { found, onType: (text: string) => SubscriptionRef.set(typed, text) }
  },
  Effect.map((props) => (
    <label>
      Place
      <input onInput={(event) => props.onType(event.currentTarget.value)} />
      <output>{props.found}</output>
    </label>
  )),
)

const Row = Effect.fn("Row")((props: { readonly name: string }) =>
  Effect.sync(() => <li>{props.name}</li>),
)

export const Names = Effect.fn("Names")(
  (props: { readonly names: Reactive.Reactive<ReadonlyArray<string>> }) => Effect.succeed(props),
  Effect.map(
    View.of(({ names }) => (
      <ul>
        {names.map((name) => (
          <Row key={name} name={name} />
        ))}
      </ul>
    )),
  ),
)

export const program = (target: HTMLElement) => mount(Page, { target, layer: Counts.layer })
