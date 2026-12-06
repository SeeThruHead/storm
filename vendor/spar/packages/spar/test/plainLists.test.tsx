import { describe, expect, it } from "@effect/vitest"
import { Effect, Layer, Ref, Schema, SubscriptionRef } from "effect"
import { App, Reactive, Renderer, Server, UiState, View } from "spar"
import * as Trees from "../src/internal/uiTrees.ts"
import * as Testing from "spar/testing"

type Item = { readonly id: string; readonly name: string; readonly n: number }

const closed = Ref.makeUnsafe<ReadonlyArray<string>>([])

const picked = Ref.makeUnsafe<ReadonlyArray<string>>([])

const Panel = Effect.fn("Panel")(
  function* ({ id }: { readonly id: string }) {
    const clicks = yield* UiState.make("clicks", Schema.Int, 0)

    yield* Effect.addFinalizer(() => Ref.update(closed, (all) => [...all, id]))

    return { id, clicks, onMore: UiState.update(clicks, (now) => now + 1) }
  },
  Effect.map((props) => (
    <button onClick={props.onMore}>
      {props.id} {props.clicks}
    </button>
  )),
)

const TakesItem = Effect.fn("TakesItem")(
  (props: { readonly item: Reactive.Reactive<Item> }) => Effect.succeed(props),
  Effect.map((props) => <b>{Reactive.map(props.item, ({ name }) => name)}</b>),
)

const RowView = View.of(({ item, on }: { readonly item: Item; readonly on: boolean }) => (
  <li class={{ on }}>
    {item.name} {item.n + 1}
  </li>
))

type Props = {
  readonly items: ReadonlyArray<Item>
  readonly least: number
  readonly chosen: string
}

const Lists = View.of((props: Props) => (
  <main>
    <ul id="views">
      {props.items.map((item) => (
        <RowView key={item.id} item={item} on={item.id === props.chosen} />
      ))}
    </ul>
    <ul id="filtered">
      {props.items
        .filter((item) => item.n >= props.least)
        .map(({ id, name: title }) => (
          <li key={id} title={title}>
            {title.toUpperCase()}
          </li>
        ))}
    </ul>
    <ul id="maybe">
      {props.items.length > 1 && props.items.map((item) => <li key={item.id}>{item.n}</li>)}
    </ul>
    <ul id="either">
      {props.items.length > 2 ? (
        <li>many</li>
      ) : (
        props.items.map((item) => {
          return <li key={item.id}>{item.n > 1 ? <b>big</b> : <i>small</i>}</li>
        })
      )}
    </ul>
    <ul id="nested">
      {props.items.map((item) => (
        <li key={item.id}>
          {item.name.split("").map((letter) => (
            <u key={letter}>{`${letter}${props.least}`}</u>
          ))}
        </li>
      ))}
    </ul>
    <ul id="handled">
      {props.items.map((item) => (
        <li key={item.id}>
          <button
            aria-label={`Pick ${item.id}`}
            onClick={() => Ref.update(picked, (all) => [...all, item.name])}
          />
          <TakesItem item={View.live(item)} />
        </li>
      ))}
    </ul>
  </main>
))

const Optional = View.of(({ items }: { readonly items?: ReadonlyArray<Item> | null }) => (
  <ul>
    {items?.map((item) => (
      <li key={item.id}>{item.name}</li>
    ))}
  </ul>
))

const Panels = View.of(({ items }: { readonly items: ReadonlyArray<Item> }) => (
  <section>
    {items.map((item) => (
      <Panel key={item.id} id={item.name} />
    ))}
  </section>
))

const PanelsByKey = View.of(({ items }: { readonly items: ReadonlyArray<Item> }) => (
  <section>
    {items.map(({ id }) => (
      <Panel key={id} id={id} />
    ))}
  </section>
))

const PanelIds = View.of(({ ids }: { readonly ids: ReadonlyArray<string> }) => (
  <section>
    {ids.map((id) => (
      <div key={id}>
        <Panel id="fixed" />
      </div>
    ))}
  </section>
))

const item = (id: string, n: number, name = id): Item => ({ id, n, name })

const start = [item("a", 1, "ant"), item("b", 2, "bee")]

const Changing = (items: Reactive.Reactive<ReadonlyArray<Item>>, rest: Partial<Props> = {}) =>
  Effect.fn("Changing")(
    () => Effect.succeed({ items, least: 2, chosen: "a", ...rest }),
    Effect.map(Lists),
  )

const withoutMarks = (html: string) => html.replace(/<!--.*?-->/g, "")

const shown = () =>
  Object.fromEntries(
    [...document.querySelectorAll("main > ul")].map((node) => [
      node.id,
      [...node.children].map(({ textContent }) => textContent).join("|"),
    ]),
  )

const atFirst = {
  views: "ant 2|bee 3",
  filtered: "BEE",
  maybe: "1|2",
  either: "small|big",
  nested: "a2n2t2|b2e2",
  handled: "ant|bee",
}

const twoLetters = [item("a", 1, "an"), item("b", 2, "be")]

const GaveItem = () => <Panels items={Reactive.succeed(start)} />

const GaveKey = () => <PanelsByKey items={Reactive.succeed(start)} />

const Fixed = () => <Lists items={twoLetters} least={2} chosen="b" />

const outcome = (page: View.Mountable<App.NoProps>) =>
  Effect.map(Effect.exit(Server.renderToString(page, { layer: Renderer.html })), String)

describe("a list in a view with plain props", () => {
  it.live("draws a row for each item and follows items that change, move, come and go", () =>
    Effect.gen(function* () {
      const items = yield* SubscriptionRef.make<ReadonlyArray<Item>>([
        item("a", 1, "ant"),
        item("b", 2, "be"),
      ])

      yield* Testing.mount(Changing(Reactive.fromRef(items)))
      yield* Testing.eventually(() =>
        expect(shown()).toEqual({
          ...atFirst,
          views: "ant 2|be 3",
          filtered: "BE",
          nested: "a2n2t2|b2e2",
          handled: "ant|be",
        }),
      )

      const [first, second] = document.querySelectorAll("#views > li")

      yield* SubscriptionRef.set(items, [item("b", 5, "cow"), item("a", 1, "ant")])
      yield* Testing.eventually(() =>
        expect(shown()).toMatchObject({
          views: "cow 6|ant 2",
          filtered: "COW",
          maybe: "5|1",
          either: "big|small",
          handled: "cow|ant",
        }),
      )
      expect([...document.querySelectorAll("#views > li")]).toEqual([second, first])
      yield* SubscriptionRef.set(items, [item("a", 3, "ant")])
      yield* Testing.eventually(() =>
        expect(shown()).toMatchObject({
          views: "ant 4",
          filtered: "ANT",
          maybe: "",
          either: "big",
        }),
      )
      expect(document.querySelector("#views > li")).toBe(first)
      yield* SubscriptionRef.set(items, [])
      yield* Testing.eventually(() => expect(shown()).toMatchObject({ views: "", nested: "" }))
    }),
  )

  it.live("follows the view's own props in a row", () =>
    Effect.gen(function* () {
      const chosen = yield* SubscriptionRef.make("a")
      const least = yield* SubscriptionRef.make(2)
      const items = [item("a", 1, "an"), item("b", 2, "be")]
      const Page = () => (
        <Lists
          items={Reactive.succeed(items)}
          least={Reactive.fromRef(least)}
          chosen={Reactive.fromRef(chosen)}
        />
      )

      yield* Testing.mount(Page)
      yield* Testing.eventually(() =>
        expect([...document.querySelectorAll("#views > li")].map((row) => row.className)).toEqual([
          "on",
          "",
        ]),
      )

      const row = document.querySelector("#views > li")

      yield* SubscriptionRef.set(chosen, "b")
      yield* Testing.eventually(() =>
        expect([...document.querySelectorAll("#views > li")].map((each) => each.className)).toEqual(
          ["", "on"],
        ),
      )
      yield* SubscriptionRef.set(least, 1)
      yield* Testing.eventually(() =>
        expect(shown()).toMatchObject({ filtered: "AN|BE", nested: "a1n1|b1e1" }),
      )
      expect(document.querySelector("#views > li")).toBe(row)
    }),
  )

  it.live("reads the item a handler needs when it runs", () =>
    Effect.gen(function* () {
      const items = yield* SubscriptionRef.make<ReadonlyArray<Item>>(start.slice(0, 1))
      const cell = yield* Reactive.fromStream(start.slice(0, 1), SubscriptionRef.changes(items))

      yield* Ref.set(picked, [])
      yield* Testing.mount(Changing(cell))
      yield* Testing.click("button", "Pick a")
      yield* SubscriptionRef.set(items, [item("a", 1, "ape")])
      yield* Testing.eventually(() => expect(shown()).toMatchObject({ handled: "ape" }))
      yield* Testing.click("button", "Pick a")
      yield* Testing.eventually(() => expect(Ref.getUnsafe(picked)).toEqual(["ant", "ape"]))
    }),
  )

  it.live("is plain where the list is, and nothing where there is none", () =>
    Effect.gen(function* () {
      yield* Testing.mount(Fixed)
      yield* Testing.eventually(() =>
        expect(shown()).toEqual({
          views: "an 2|be 3",
          filtered: "BE",
          maybe: "1|2",
          either: "small|big",
          nested: "a2n2|b2e2",
          handled: "an|be",
        }),
      )

      const items = yield* SubscriptionRef.make<ReadonlyArray<Item> | null>(null)
      const Page = () => (
        <aside>
          <Optional />
          <Optional items={null} />
          <Optional items={Reactive.fromRef(items)} />
        </aside>
      )

      yield* Testing.mount(Page)
      yield* Testing.eventually(() => expect(document.querySelector("aside")?.textContent).toBe(""))
      yield* SubscriptionRef.set(items, start)
      yield* Testing.eventually(() =>
        expect(document.querySelector("aside")?.textContent).toBe("antbee"),
      )
    }),
  )

  it.live("keeps a row's own state with its key, and closes it with the row", () =>
    Effect.gen(function* () {
      const ids = yield* SubscriptionRef.make<ReadonlyArray<string>>(["x", "y"])
      const tree = Trees.makeTree()
      const Page = () => <PanelIds ids={Reactive.fromRef(ids)} />

      yield* Ref.set(closed, [])
      yield* Testing.mount(Page).pipe(Effect.provideService(Trees.Tree, tree))
      yield* Testing.eventually(() =>
        expect(tree.snapshot().map(({ path }) => path.at(-1))).toEqual(["Panel[x]", "Panel[y]"]),
      )
      yield* SubscriptionRef.set(ids, ["y"])
      yield* Testing.eventually(() => expect(Ref.getUnsafe(closed)).toEqual(["fixed"]))
    }),
  )

  it.live("refuses to give a row's item to a component that reads it once", () =>
    Effect.gen(function* () {
      expect(yield* outcome(GaveItem)).toContain("SPAR_REACTIVE_GIVEN_ONCE")
    }),
  )

  it.live("gives a row its key as what it is, to a component that reads its props once too", () =>
    Effect.gen(function* () {
      yield* Testing.mount(GaveKey)
      yield* Testing.find("button", "a 0")
      yield* Testing.find("button", "b 0")
    }),
  )

  it.live("stops on two rows with one key", () =>
    Effect.gen(function* () {
      const Page = Changing(Reactive.succeed([item("a", 1), item("a", 2)]))
      const target = document.createElement("div")
      const exit = yield* Effect.exit(App.mount(Page, { target, layer: Layer.empty }))

      expect(String(exit)).toContain("share a key")
    }),
  )

  it.live("is drawn on the server, and taken over with its rows kept", () =>
    Effect.gen(function* () {
      const items = yield* SubscriptionRef.make<ReadonlyArray<Item>>(twoLetters)
      const Page = Changing(Reactive.fromRef(items))
      const html = yield* Server.renderToString(Page, { layer: Renderer.html })
      const target = document.createElement("div")

      expect(withoutMarks(html)).toContain('<ul id="maybe"><li>1</li><li>2</li></ul>')
      target.insertAdjacentHTML("beforeend", html)
      yield* Effect.acquireRelease(
        Effect.sync(() => document.body.appendChild(target)),
        (node) => Effect.sync(() => node.remove()),
      )

      const sent = [...target.querySelectorAll("#views > li")]

      yield* Effect.forkScoped(App.hydrate(Page, { target, layer: Layer.empty }), {
        startImmediately: true,
      })
      yield* SubscriptionRef.set(items, [item("b", 2, "be"), item("a", 7, "an")])
      yield* Testing.eventually(() => expect(shown()).toMatchObject({ views: "be 3|an 8" }))
      expect([...target.querySelectorAll("#views > li")]).toEqual(sent.toReversed())
    }),
  )
})
