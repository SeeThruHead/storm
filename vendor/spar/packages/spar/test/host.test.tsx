import { describe, expect, it } from "@effect/vitest"
import { screen } from "@testing-library/dom"
import { Context, Effect, Layer, Option, Ref, Schema, Stream, SubscriptionRef } from "effect"
import { App, Part, Renderer, Server, UiState, View } from "spar"
import * as Testing from "spar/testing"
import type { Host } from "../src/render/internal/dom.ts"
import { HandleTypeId } from "../src/render/internal/handle.ts"
import { hosted } from "../src/render/internal/hosted.ts"
import { withParts } from "../src/render/internal/parts.ts"

const noted = Ref.makeUnsafe<ReadonlyArray<string>>([])

const note = (text: string) => Ref.update(noted, (all) => [...all, text])

const saw = (...expected: ReadonlyArray<string>) =>
  Testing.eventually(() => expect(Ref.getUnsafe(noted)).toEqual(expected))

class Ink extends Context.Service<Ink, { readonly colour: string }>()("test/Ink") {}

const ink = Layer.succeed(Ink, { colour: "red" })

const Drawing = Effect.fn("Drawing")(
  function* () {
    const size = yield* UiState.make("size", Schema.Int, 1)
    const shown = yield* UiState.make("shown", Schema.Boolean, true)
    const canvas = yield* Part.host(
      "canvas",
      Effect.fnUntraced(function* (element) {
        const { colour } = yield* Ink

        yield* Effect.acquireRelease(note(`on ${element.isConnected} ${colour}`), () => note("off"))
        yield* Stream.runForEach(size.changes, (now) =>
          Effect.sync(() => {
            element.setAttribute("width", String(now))
          }),
        )
      }),
    )

    return {
      canvas,
      shown: UiState.value(shown),
      onGrow: UiState.update(size, (now) => now + 1),
      onFlip: UiState.update(shown, (now) => !now),
    }
  },
  Effect.map(
    View.of((props) => (
      <main>
        {props.shown ? <canvas use={props.canvas} aria-label="drawing" /> : null}
        <button onClick={props.onGrow}>Grow</button>
        <button onClick={props.onFlip}>Flip</button>
      </main>
    )),
  ),
)

const widthIs = (width: number) =>
  Testing.eventually(() => expect(screen.getByLabelText("drawing")).toHaveProperty("width", width))

describe("an element handed to an Effect of its component", () => {
  it.live("is handed over once it is on the page, and is driven by what the Effect follows", () =>
    Effect.gen(function* () {
      yield* Ref.set(noted, [])
      yield* Testing.mount(Drawing).pipe(Effect.provide(ink))
      yield* widthIs(1)
      yield* saw("on true red")
      yield* Testing.click("button", "Grow")
      yield* widthIs(2)
      yield* saw("on true red")
    }),
  )

  it.live("is let go when it leaves the page, and handed over again when it is back", () =>
    Effect.gen(function* () {
      yield* Ref.set(noted, [])
      yield* Effect.scoped(
        Effect.gen(function* () {
          yield* Testing.mount(Drawing).pipe(Effect.provide(ink))
          yield* saw("on true red")
          yield* Testing.click("button", "Flip")
          yield* saw("on true red", "off")
          yield* Testing.click("button", "Grow")
          yield* Testing.click("button", "Flip")
          yield* saw("on true red", "off", "on true red")
          yield* widthIs(2)
        }),
      )
      yield* saw("on true red", "off", "on true red", "off")
    }),
  )

  it.live("is kept when its Effect is done, and what that started goes on, until it leaves", () =>
    Effect.gen(function* () {
      yield* Ref.set(noted, [])
      yield* Effect.scoped(
        Effect.gen(function* () {
          yield* Testing.mount(Started)
          yield* saw("made", "tick")
          yield* Effect.sleep("30 millis")
          yield* saw("made", "tick")
        }),
      )
      yield* saw("made", "tick", "stopped", "released")
    }),
  )

  it.live("is handed over when it is on the page, and not while it is being built", () =>
    Effect.gen(function* () {
      yield* Ref.set(noted, [])

      const node = document.createElement("canvas")
      const ref = yield* SubscriptionRef.make(Option.some<Host>(node))

      yield* Effect.forkScoped(
        hosted({ [HandleTypeId]: ref }, (element) => note(`on ${element.isConnected}`)),
      )
      yield* Effect.sleep("30 millis")
      yield* saw()
      yield* Effect.sync(() => document.body.append(node))
      yield* saw("on true")
      yield* Effect.sync(() => node.remove())
    }),
  )

  it.live("is never handed over on the server", () =>
    Effect.gen(function* () {
      yield* Ref.set(noted, [])

      const html = yield* Server.renderToString(Drawing, {
        layer: Layer.merge(Renderer.html, ink),
      })

      expect(html).toContain("<canvas")
      yield* Effect.sleep("20 millis")
      yield* saw()
    }),
  )
})

const Started = Effect.fn("Started")(
  function* () {
    const canvas = yield* Part.host("canvas", () =>
      Effect.gen(function* () {
        yield* Effect.acquireRelease(note("made"), () => note("released"))
        yield* Effect.forkScoped(
          Effect.andThen(note("tick"), Effect.never).pipe(Effect.ensuring(note("stopped"))),
        )
      }),
    )

    return { canvas }
  },
  Effect.map((props) => <canvas use={props.canvas} />),
)

const Broken = Effect.fn("Broken")(
  function* () {
    const canvas = yield* Part.host("canvas", () => Effect.die("no context"))

    return { canvas }
  },
  Effect.map((props) => (
    <main>
      <canvas use={props.canvas} />
      <p>The rest</p>
    </main>
  )),
)

describe("an Effect of an element that dies", () => {
  it.live("is reported as its component's, and leaves the rest of the page", () =>
    Effect.gen(function* () {
      const crashes = yield* Ref.make<ReadonlyArray<unknown>>([])
      const target = document.body.appendChild(document.createElement("div"))

      yield* Effect.forkScoped(
        App.mount(Broken, { target, layer: Layer.empty }).pipe(
          Effect.provideService(App.CrashReporter, (defect, where) =>
            Ref.update(crashes, (all) => [...all, [defect, where.in]]),
          ),
        ),
      )
      yield* Testing.findText("The rest")
      yield* Effect.sleep("30 millis")
      expect(yield* Ref.get(crashes)).toEqual([["no context", ["Broken"]]])
      expect(target.querySelector("canvas")).not.toBeNull()
      yield* Effect.sync(() => target.remove())
    }),
  )
})

describe("a part for one kind of element", () => {
  it("dies on another, with both named", () => {
    const field = Part.forInput({ type: "text" })

    expect(() => withParts({ use: [null, field] }, "canvas")).toThrow("SPAR_ATTRIBUTE_NOT_SET")
    expect(() => withParts({ use: field }, "canvas")).toThrow("<input>, on <canvas>")
    expect(withParts({ use: field }, "input")["type"]).toBe("text")
  })
})
