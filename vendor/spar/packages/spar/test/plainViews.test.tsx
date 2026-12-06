import { describe, expect, expectTypeOf, it } from "@effect/vitest"
import { Deferred, Effect, Ref, Schema, SubscriptionRef } from "effect"
import { Events, Props, Reactive, Renderer, Server, UiState, View } from "spar"
import type { Action, Element } from "spar"
import * as Testing from "spar/testing"

type CountProps = {
  readonly label: string
  readonly count: number
  readonly note?: string
}

const CountView = View.of(({ label, count, note }: CountProps) => (
  <p class={{ high: count > 2, named: label !== "" }} data-count={`${count} of ${label}`}>
    {label}: {count + 1} {note ?? ""}
  </p>
))

type BareProps = { readonly count: number; readonly onAdd: Action }

const BareView = ({ count, onAdd }: BareProps) => (
  <button onClick={onAdd}>{count > 2 ? <b>{count + 1}</b> : <i>{count}</i>}</button>
)

function DeclaredView(props: { readonly count: number }) {
  return props.count > 2 ? <b>{props.count + 1}</b> : <i>{props.count}</i>
}

const ListView = <A,>(props: {
  readonly items: ReadonlyArray<A>
  readonly label: (item: A) => string
}) => <p>{props.items.map(props.label).join()}</p>

const FormView = ({ onSend }: { readonly onSend: Effect.Effect<void> }) => (
  <form aria-label="Send" onSubmit={Events.prevent(onSend)} />
)

const BareCounter = Effect.fn("BareCounter")(
  function* () {
    const count = yield* UiState.make("count", Schema.Int, 1)

    return { count: UiState.value(count), onAdd: UiState.update(count, (now) => now + 1) }
  },
  Effect.map(View.of(BareView)),
)

const PartsView = View.of(
  (props: { readonly user: { readonly name: string }; readonly n: number }) => (
    <output aria-label={props.user.name.toUpperCase()}>
      {[props.n, " ", props.n * 2]}
      {((x: number) => x + props.n)(1)}
    </output>
  ),
)

const noted = Ref.makeUnsafe<ReadonlyArray<number>>([])

const Counter = Effect.fn("Counter")(
  function* ({ label }: { readonly label: string }) {
    const count = yield* UiState.make("count", Schema.Int, 0)
    const draft = yield* UiState.make("draft", Schema.String, "")

    return {
      label,
      draft,
      count: Reactive.map(count, (now) => now),
      canAdd: Reactive.map(count, (now) => now < 2),
      clicked: (now: number) => Ref.update(noted, (all) => [...all, now]),
      onAdd: UiState.update(count, (now) => now + 1),
      onNothing: Effect.void,
    }
  },
  Effect.map(
    View.of((props) => (
      <section aria-label={props.label}>
        <CountView label={props.label} count={props.count} note={props.canAdd ? "more" : "full"} />
        <input
          aria-label="Draft"
          value={props.draft}
          onInput={(event) => UiState.set(props.draft, event.currentTarget.value)}
        />
        <button onClick={props.canAdd ? props.onAdd : props.onNothing}>Add</button>
        <button onClick={() => props.clicked(props.count)}>Note</button>
        <output style={{ opacity: props.count / 10 }}>{props.draft}</output>
      </section>
    )),
  ),
)

const Nothing = () => <p />

const Schemed = Props.view({ label: Schema.String, count: Schema.Int })(({ label, count }) => (
  <em>
    {label} {count + 1}
  </em>
))

const changing = Reactive.succeed(1)

const GaveOnce = () => <GivesOnce count={changing} />

const GaveAll = () => <GivesAll label={changing} />

const GaveComputed = () => <GivesComputed count={changing} />

const GaveFixed = () => <GivesComputed count={1} />

const outcome = (page: () => Element) =>
  Effect.map(Effect.exit(Server.renderToString(page, { layer: Renderer.html })), String)

const TakesOnce = Effect.fn("TakesOnce")(
  ({ label }: { readonly label: number }) => Effect.succeed({ label }),
  Effect.map((props) => <i>{props.label}</i>),
)

const TakesReactive = Effect.fn("TakesReactive")(
  (props: { readonly count: Reactive.Reactive<number> }) => Effect.succeed(props),
  Effect.map((props) => <b>{props.count}</b>),
)

const GivesOnce = View.of(({ count }: { readonly count: number }) => <TakesOnce label={count} />)

const GivesAll = View.of((props: { readonly label: number }) => <TakesOnce {...props} />)

const GivesComputed = View.of(({ count }: { readonly count: number }) => (
  <TakesOnce label={count + 1} />
))

const Hands = View.of(({ count }: { readonly count: number }) => (
  <p>
    <TakesReactive count={View.live(count)} />
    <TakesReactive count={View.live(count * 10)} />
  </p>
))

const Spread = View.of((props: CountProps) => <CountView {...props} />)

const Apples = () => <Counter label="Apples" />

const Pears = () => <Counter label="Pears" />

const Figs = () => <Counter label="Figs" />

const Sent = () => <Spread label="c" count={Reactive.succeed(4)} />

const text = (selector: string) => document.querySelector(selector)?.textContent

const shows = (selector: string, expected: string) =>
  Testing.eventually(() => expect(text(selector)).toBe(expected))

describe("a view written with plain props", () => {
  it.live("follows what its expressions read, and runs once", () =>
    Effect.gen(function* () {
      yield* Testing.mount(Apples)
      yield* shows("p", "Apples: 1 more")

      const node = document.querySelector("p")

      yield* Testing.click("button", "Add")
      yield* shows("p", "Apples: 2 more")
      yield* Testing.click("button", "Add")
      yield* Testing.click("button", "Add")
      yield* shows("p", "Apples: 3 full")
      expect(document.querySelector("p")).toBe(node)
      expect(node?.className).toBe("named")
      expect(node?.dataset["count"]).toBe("2 of Apples")
      expect(document.querySelector("output")?.style.opacity).toBe("0.2")
    }),
  )

  it.live("keeps UI state a handle an input binds to", () =>
    Effect.gen(function* () {
      yield* Testing.mount(Pears)
      yield* Testing.fill("textbox", "Draft", "hello")
      yield* shows("output", "hello")
    }),
  )

  it.live("reads the value a handler needs when it runs", () =>
    Effect.gen(function* () {
      yield* Ref.set(noted, [])
      yield* Testing.mount(Figs)
      yield* Testing.click("button", "Note")
      yield* Testing.click("button", "Add")
      yield* shows("p", "Figs: 2 more")
      yield* Testing.click("button", "Note")
      yield* Testing.eventually(() => expect(Ref.getUnsafe(noted)).toEqual([0, 1]))
    }),
  )

  it.live("takes each prop plain or reactive, and stays plain where nothing changes", () =>
    Effect.gen(function* () {
      const count = yield* SubscriptionRef.make(1)
      const Page = () => (
        <main>
          <CountView label="a" count={1} />
          <CountView label={Reactive.succeed("b")} count={Reactive.fromRef(count)} note="x" />
          <Spread label="c" count={Reactive.fromRef(count)} />
          <PartsView user={{ name: "ada" }} n={Reactive.fromRef(count)} />
        </main>
      )

      yield* Testing.mount(Page)
      yield* Testing.eventually(() =>
        expect([...document.querySelectorAll("p")].map((node) => node.textContent)).toEqual([
          "a: 2 ",
          "b: 2 x",
          "c: 2 ",
        ]),
      )
      yield* SubscriptionRef.set(count, 5)
      yield* Testing.eventually(() =>
        expect([...document.querySelectorAll("p")].map((node) => node.textContent)).toEqual([
          "a: 2 ",
          "b: 6 x",
          "c: 6 ",
        ]),
      )
      expect(document.querySelectorAll("p")[1]?.className).toBe("named high")
      expect((yield* Testing.find("status", "ADA")).textContent).toBe("5 106")
    }),
  )

  it.live("hands a child a Reactive where it asks for one", () =>
    Effect.gen(function* () {
      const count = yield* SubscriptionRef.make(1)
      const Page = () => <Hands count={Reactive.fromRef(count)} />

      yield* Testing.mount(Page)
      yield* shows("p", "110")
      yield* SubscriptionRef.set(count, 2)
      yield* shows("p", "220")
    }),
  )

  it.live("refuses to give what changes to a component that reads it once", () =>
    Effect.gen(function* () {
      expect(yield* outcome(GaveOnce)).toContain("SPAR_REACTIVE_GIVEN_ONCE")
      expect(yield* outcome(GaveAll)).toContain("SPAR_REACTIVE_GIVEN_ONCE")
      expect(yield* outcome(GaveComputed)).toContain("SPAR_REACTIVE_GIVEN_ONCE")
      expect(yield* outcome(GaveFixed)).toContain("<i>2</i>")
    }),
  )

  it.live("is the same with Schemas, which take a value or a Reactive", () =>
    Effect.gen(function* () {
      const count = yield* SubscriptionRef.make(1)
      const Page = () => (
        <main>
          <Schemed label="a" count={1} />
          <Schemed label={Reactive.succeed("b")} count={Reactive.fromRef(count)} />
        </main>
      )

      yield* Testing.mount(Page)
      yield* shows("main", "a 2b 2")
      yield* SubscriptionRef.set(count, 4)
      yield* shows("main", "a 2b 5")
    }),
  )

  it.live("is the same for a function with nothing around it, as a tag", () =>
    Effect.gen(function* () {
      const count = yield* SubscriptionRef.make(1)
      const items = Reactive.map(Reactive.fromRef(count), (now) => [{ id: `a${now}` }])
      const Page = () => (
        <main>
          <BareView count={1} onAdd={Effect.void} />
          <BareView count={Reactive.fromRef(count)} onAdd={Effect.void} />
          <DeclaredView count={Reactive.fromRef(count)} />
          <ListView items={items} label={(item) => item.id} />
        </main>
      )

      yield* Testing.mount(Page)
      yield* shows("main", "111a1")
      yield* SubscriptionRef.set(count, 4)
      yield* shows("main", "155a4")
    }),
  )

  it.live("takes a function by name to hand it to Effect.map", () =>
    Effect.gen(function* () {
      yield* Testing.mount(BareCounter)
      yield* shows("button", "1")
      yield* Effect.sync(() => document.querySelector("button")?.click())
      yield* shows("button", "2")
      yield* Effect.sync(() => document.querySelector("button")?.click())
      yield* shows("button", "4")
    }),
  )

  it.live("keeps what Events.prevent asks for, of an action or a Reactive of one", () =>
    Effect.gen(function* () {
      const sent = yield* Deferred.make<void>()
      const Page = () => <FormView onSend={Effect.asVoid(Deferred.succeed(sent, undefined))} />

      yield* Testing.mount(Page)

      const form = document.querySelector("form")
      const event = new SubmitEvent("submit", { cancelable: true, bubbles: true })

      form?.dispatchEvent(event)
      expect(event.defaultPrevented).toBe(true)
      yield* Deferred.await(sent)
    }),
  )

  it.live("is drawn on the server", () =>
    Effect.gen(function* () {
      const html = yield* Server.renderToString(Sent, { layer: Renderer.html })

      expect(html.replaceAll("<!--,-->", "")).toContain("c: 5 ")
      expect(html).toContain('data-count="4 of c"')
    }),
  )

  it("is refused when the plugin did not build it", () => {
    const { of, live } = View
    const { view } = Props

    expect(() => of((_props: CountProps) => <p />)).toThrow("SPAR_VIEW_NOT_BUILT")
    expect(() => live(1)).toThrow("SPAR_VIEW_NOT_BUILT")
    expect(() => view({})(Nothing)).toThrow("SPAR_VIEW_NOT_BUILT")
  })

  it("is one the types hold to its props", () => {
    expectTypeOf(CountView).toBeCallableWith({ label: "a", count: 1 })
    expectTypeOf(CountView).toBeCallableWith({ label: "a", count: Reactive.succeed(1) })
    expectTypeOf<{ readonly label: string; readonly count: string }>().not.toExtend<
      Parameters<typeof CountView>[0]
    >()
  })
})
