import { describe, expect, it } from "@effect/vitest"
import { Effect, Fiber, Layer, Logger, Schema, SubscriptionRef } from "effect"
import { vi } from "vitest"
import { App, Props, Reactive, View } from "spar"

const NavLink = Effect.fn("NavLink")(
  (props: { readonly label: string }) => Effect.succeed(props),
  Effect.map((props) => <a>{props.label}</a>),
  Props.of({ label: Schema.String }),
)

const Row = View.of(({ agent }: { readonly agent: { readonly title: string } }) => (
  <li>
    <NavLink label={agent.title} />
  </li>
))

const Page = Effect.fn("Page")(
  function* () {
    const agent = yield* SubscriptionRef.make({ title: "Ada" })

    return { agent: Reactive.fromRef(agent) }
  },
  Effect.map((props) => (
    <ul>
      <Row agent={props.agent} />
    </ul>
  )),
)

const Quiet = Effect.fn("Quiet")(
  function* () {
    return yield* Effect.succeed({})
  },
  Effect.map(() => <p>Fine</p>),
)

const said = Effect.fnUntraced(function* (component: typeof Page) {
  const lines = vi.fn<(line: string) => void>()
  const heard = Logger.make(({ message, cause }) => lines(`${String(message)} ${String(cause)}`))
  const target = document.body.appendChild(document.createElement("div"))
  const app = yield* App.mount(component, { target, layer: Layer.empty }).pipe(
    Effect.provide(Logger.layer([heard])),
    Effect.forkChild({ startImmediately: true }),
  )

  yield* Effect.sleep("20 millis")
  yield* Fiber.interrupt(app)
  target.remove()

  return lines.mock.calls.map(([line]) => line)
})

describe("an app that stops", () => {
  it.live("logs why, so a refused prop is never silent", () =>
    Effect.gen(function* () {
      const [line] = yield* said(Page)

      expect(line).toContain("App.mount stopped")
      expect(line).toContain("SPAR_REACTIVE_GIVEN_ONCE")
      expect(yield* said(Quiet)).toEqual([])
    }),
  )
})
