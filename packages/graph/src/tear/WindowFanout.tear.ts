import { assert, choice, host, test, type Choice } from "@anomaly/tear/mbt"
import { Outage } from "@storm/primitives/FactLog.testing.ts"
import { Effect, Option, Ref, Schema } from "effect"
import {
  firstAgent,
  keyNumbered,
  openStormWithTwoAgents,
  secondAgent,
  sendFromWindow,
  sentTo,
  settled,
  type StormApp
} from "./StormUnderTest.ts"

type Typed = { readonly text: string; readonly key: string }

type Act =
  | ({ readonly op: "send" } & Typed)
  | { readonly op: "storeHiccup"; readonly to: string }
  | ({ readonly op: "retry" } & Typed)

const Reply = Schema.Struct({ text: Schema.String, key: Schema.String, outcome: Schema.String })

type Reply = typeof Reply.Type

const replyOf = Schema.decodeUnknownOption(Reply)

type Snap = { readonly received: ReadonlyArray<{ readonly to: string; readonly text: string }> }

type State = { failed: Array<Typed>; texts: number }

const writesThatFailEveryTry = 3

const hiccup = (to: string) => Outage.use((down) => down.failNext(writesThatFailEveryTry, sentTo(to)))

const typed = (message: Typed) =>
  Effect.map(
    Effect.tap(sendFromWindow(message), () => settled),
    (outcome): Reply => ({ ...message, outcome })
  )

const fanoutHost = host<StormApp, Act, Reply | null, Snap>({
  open: () => openStormWithTwoAgents(),
  act: (app, action) =>
    app.runtime.runPromise(action.op === "storeHiccup" ? Effect.as(hiccup(action.to), null) : typed(action)),
  observe: (app) => app.runtime.runPromise(Effect.map(Ref.get(app.seen), (received) => ({ received }))),
  close: (app) => app.runtime.dispose()
})

const deliveredTwice = (received: Snap["received"]) => {
  const counts = Map.groupBy(received, ({ to, text }) => `${to} <- ${text}`)

  return [...counts].filter(([, copies]) => copies.length > 1).map(([delivery]) => delivery)
}

export default test<Act, State, { storm: typeof fanoutHost }>({
  id: "storm-window-fanout",
  description:
    "a message typed once in a window with two edges reaches each agent at most once, even after the user retries it",
  maxSteps: 6,
  hosts: { storm: fanoutHost },
  state: () => ({ failed: [], texts: 0 }),
  choices: (w): Array<Choice<Act>> => [
    choice<Act>({ op: "send", text: `message ${w.state.texts + 1}`, key: keyNumbered(w.state.texts + 1) }, 2),
    choice<Act>({ op: "storeHiccup", to: firstAgent }),
    choice<Act>({ op: "storeHiccup", to: secondAgent }),
    ...w.state.failed.slice(0, 1).map((failed) => choice<Act>({ op: "retry", ...failed }, 2))
  ],
  act(w, action) {
    if (action.op === "send") w.state.texts += 1

    w.hosts.storm.send(action)
  },
  reply(w, _sent, raw) {
    const reply = replyOf(raw)

    if (Option.isNone(reply)) return
    const { text, key, outcome } = reply.value

    w.state.failed = [
      ...w.state.failed.filter((item) => item.key !== key),
      ...(outcome === "sent" ? [] : [{ text, key }])
    ]
  },
  check(w) {
    const twice = deliveredTwice(w.snapshots.storm.received)

    assert(twice.length === 0, "received-at-most-once", `delivered more than once: ${twice.join(", ")}`)
  }
})
