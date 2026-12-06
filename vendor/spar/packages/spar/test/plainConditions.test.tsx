import { describe, expect, it } from "@effect/vitest"
import { Effect, Layer, Ref, Schema, SubscriptionRef } from "effect"
import { App, Reactive, Renderer, Server, UiState, View } from "spar"
import type { Element } from "spar"
import * as Testing from "spar/testing"
import type { OpenProps } from "./handleProps.ts"

const closed = Ref.makeUnsafe<ReadonlyArray<string>>([])

const Panel = Effect.fn("Panel")(
  function* ({ name }: { readonly name: string }) {
    const clicks = yield* UiState.make("clicks", Schema.Int, 0)

    yield* Effect.addFinalizer(() => Ref.update(closed, (all) => [...all, name]))

    return { name, clicks, onMore: UiState.update(clicks, (now) => now + 1) }
  },
  Effect.map((props) => (
    <button onClick={props.onMore}>
      {props.name} {props.clicks}
    </button>
  )),
)

type Props = {
  readonly open: boolean
  readonly size: number
  readonly name?: string
}

const Chooses = View.of((props: Props) => (
  <main>
    <div id="either">{props.open ? <b>open {props.size + 1}</b> : <i>closed</i>}</div>
    <div id="and">{props.size > 1 && <u>{props.name ?? "none"}</u>}</div>
    <div id="nested">
      {props.size > 2 ? <b>big</b> : props.size > 1 ? <i>middle</i> : props.name}
    </div>
    <div id="nothing">{props.open ? null : <b>shut</b>}</div>
    <div id="many">
      {props.open ? (
        <>
          <b>one</b>
          <b>two</b>
        </>
      ) : (
        "none"
      )}
    </div>
    <div id="inner">{props.open && <p>{props.size > 1 ? <b>deep</b> : <i>shallow</i>}</p>}</div>
    <div id="list">{[props.open ? <b>a</b> : <i>b</i>, "!"]}</div>
    <div id="text">{props.open && "words"}</div>
  </main>
))

const Holds = View.of(({ open }: { readonly open: boolean }) => (
  <section>{open ? <Panel name="Open" /> : <Panel name="Shut" />}</section>
))

const Slotted = ({ slot }: { readonly slot: Element }) => <aside>{slot}</aside>

const Slots = View.of(({ open }: { readonly open: boolean }) => (
  <Slotted slot={open ? <b>in</b> : <i>out</i>} />
))

const shown = () =>
  Object.fromEntries(
    [...document.querySelectorAll("main > div")].map((node) => [node.id, node.innerHTML]),
  )

const withoutMarks = (html: string) => html.replace(/<!--.*?-->/g, "")

const texts = () =>
  Object.fromEntries(Object.entries(shown()).map(([id, html]) => [id, withoutMarks(html)]))

const whenOpen = {
  either: "<b>open 2</b>",
  and: "",
  nested: "ada",
  nothing: "",
  many: "<b>one</b><b>two</b>",
  inner: "<p><i>shallow</i></p>",
  list: "<b>a</b>!",
  text: "words",
}

const Changing = (open: Reactive.Reactive<boolean>, size: Reactive.Reactive<number>) =>
  Effect.fn("Changing")(() => Effect.succeed({ open, size, name: "ada" }), Effect.map(Chooses))

const Fixed = () => <Chooses open size={1} name="ada" />

const FixedShut = () => <Chooses open={false} size={0} name="ada" />

const Tests = View.of(({ open }: OpenProps) => <p>{open ? <b>always</b> : <i>never</i>}</p>)

const Negates = View.of(({ open }: OpenProps) => <p title={!open ? "a" : "b"}>x</p>)

const shout = (given: unknown) => String(given)

const Calls = View.of(({ open }: OpenProps) => <p>{shout(open)}</p>)

const changing = Reactive.succeed("now")

const Passes = View.of(({ open }: { readonly open: boolean }) => <p>{open ? changing : 1}</p>)

const Passed = () => <Passes open={Reactive.succeed(true)} />

const testing = (view: typeof Tests) =>
  Effect.fn("Testing")(function* () {
    return { open: yield* UiState.make("open", Schema.Boolean, false) }
  }, Effect.map(view))

const outcome = (page: View.Mountable<App.NoProps>) =>
  Effect.map(Effect.exit(Server.renderToString(page, { layer: Renderer.html })), String)

describe("choosing what to show in a view with plain props", () => {
  it.live("shows one arm or the other, as JSX, text or nothing, and follows the change", () =>
    Effect.gen(function* () {
      const open = yield* SubscriptionRef.make(true)
      const size = yield* SubscriptionRef.make(1)

      yield* Testing.mount(Changing(Reactive.fromRef(open), Reactive.fromRef(size)))
      yield* Testing.eventually(() => expect(texts()).toEqual(whenOpen))

      yield* SubscriptionRef.set(size, 2)
      yield* Testing.eventually(() =>
        expect(texts()).toEqual({
          ...whenOpen,
          either: "<b>open 3</b>",
          and: "<u>ada</u>",
          nested: "<i>middle</i>",
          inner: "<p><b>deep</b></p>",
        }),
      )
      yield* SubscriptionRef.set(open, false)
      yield* Testing.eventually(() =>
        expect(texts()).toEqual({
          either: "<i>closed</i>",
          and: "<u>ada</u>",
          nested: "<i>middle</i>",
          nothing: "<b>shut</b>",
          many: "none",
          inner: "",
          list: "<i>b</i>!",
          text: "",
        }),
      )
      yield* SubscriptionRef.set(size, 3)
      yield* Testing.eventually(() => expect(texts()["nested"]).toBe("<b>big</b>"))
    }),
  )

  it.live("leaves what it shows alone while the same arm holds", () =>
    Effect.gen(function* () {
      const open = yield* SubscriptionRef.make(true)
      const size = yield* SubscriptionRef.make(3)

      yield* Testing.mount(Changing(Reactive.fromRef(open), Reactive.fromRef(size)))
      yield* Testing.eventually(() => expect(texts()["nested"]).toBe("<b>big</b>"))

      const node = document.querySelector("#nested b")

      yield* SubscriptionRef.set(size, 4)
      yield* Testing.eventually(() => expect(texts()["either"]).toBe("<b>open 5</b>"))
      expect(document.querySelector("#nested b")).toBe(node)
    }),
  )

  it.live("is plain where the props are", () =>
    Effect.gen(function* () {
      yield* Effect.scoped(
        Effect.gen(function* () {
          yield* Testing.mount(Fixed)
          yield* Testing.eventually(() => expect(texts()).toEqual(whenOpen))
        }),
      )
      yield* Testing.mount(FixedShut)
      yield* Testing.eventually(() =>
        expect(texts()).toEqual({
          either: "<i>closed</i>",
          and: "",
          nested: "ada",
          nothing: "<b>shut</b>",
          many: "none",
          inner: "",
          list: "<i>b</i>!",
          text: "",
        }),
      )
    }),
  )

  it.live("mounts a component in an arm in the view's place, and closes it when it goes", () =>
    Effect.gen(function* () {
      const open = yield* SubscriptionRef.make(true)
      const Page = () => <Holds open={Reactive.fromRef(open)} />

      yield* Ref.set(closed, [])
      yield* Testing.mount(Page)
      yield* Testing.click("button", "Open 0")
      yield* Testing.find("button", "Open 1")
      yield* SubscriptionRef.set(open, false)
      yield* Testing.find("button", "Shut 0")
      yield* Testing.gone("button", "Open 1")
      yield* Testing.eventually(() => expect(Ref.getUnsafe(closed)).toEqual(["Open"]))
    }),
  )

  it.live("is given to a component as an element", () =>
    Effect.gen(function* () {
      const open = yield* SubscriptionRef.make(true)
      const Page = () => <Slots open={Reactive.fromRef(open)} />

      yield* Testing.mount(Page)
      yield* Testing.findText("in")
      yield* SubscriptionRef.set(open, false)
      yield* Testing.findText("out")
      yield* Testing.eventually(() => expect(document.querySelector("aside b")).toBeNull())
    }),
  )

  it.live("is drawn on the server, and taken over with its nodes kept", () =>
    Effect.gen(function* () {
      const open = yield* SubscriptionRef.make(true)
      const size = Reactive.succeed(2)
      const Page = Changing(Reactive.fromRef(open), size)
      const html = yield* Server.renderToString(Page, { layer: Renderer.html })
      const target = document.createElement("div")

      expect(withoutMarks(html)).toContain('<div id="either"><b>open 3</b></div>')
      expect(withoutMarks(html)).toContain('<div id="nested"><i>middle</i></div>')
      target.insertAdjacentHTML("beforeend", html)
      yield* Effect.acquireRelease(
        Effect.sync(() => document.body.appendChild(target)),
        (node) => Effect.sync(() => node.remove()),
      )

      const sent = target.querySelector("#either b")

      yield* Effect.forkScoped(App.hydrate(Page, { target, layer: Layer.empty }), {
        startImmediately: true,
      })
      yield* Testing.eventually(() => expect(texts()["either"]).toBe("<b>open 3</b>"))
      expect(target.querySelector("#either b")).toBe(sent)
      yield* SubscriptionRef.set(open, false)
      yield* Testing.eventually(() => expect(texts()["either"]).toBe("<i>closed</i>"))
    }),
  )

  it.live("follows the value of a handle where only its value can be meant", () =>
    Effect.gen(function* () {
      expect(yield* outcome(testing(Tests))).toContain("<i>never</i>")
      expect(yield* outcome(testing(Negates))).toContain('title=\\"a\\"')
      expect(yield* outcome(testing(Calls))).toContain("SPAR_HANDLE_IN_A_CALL")
      expect(yield* outcome(Passed)).toContain("SPAR_REACTIVE_IN_A_HOLE")
    }),
  )
})
