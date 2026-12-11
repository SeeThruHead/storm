import { choice, expect, host, test, type Choice } from "@anomaly/tear/mbt"
import { Effect, Ref } from "effect"
import {
  closeScheduledStorm,
  firstAgent,
  keyNumbered,
  openScheduledStorm,
  readIn,
  runIn,
  sendFromWindow,
  sentFacts,
  type ScheduledStorm
} from "./StormUnderTest.ts"

type Act = { readonly op: "send"; readonly text: string; readonly key: string }

type Snap = { readonly inChat: ReadonlyArray<string>; readonly agentRead: ReadonlyArray<string> }

type State = { texts: number }

const agentRead = (app: ScheduledStorm) =>
  Effect.map(Ref.get(app.seen), (received) => received.filter(({ to }) => to === firstAgent).map(({ text }) => text))

const orderHost = host<ScheduledStorm, Act, string, Snap>({
  open: () => openScheduledStorm(),
  act: (app, action) => runIn(app, sendFromWindow(action)),
  observe: (app) => readIn(app, Effect.all({ inChat: sentFacts(firstAgent), agentRead: agentRead(app) })),
  scheduler: (app) => app.scheduler,
  close: (app) => closeScheduledStorm(app)
})

export default test<Act, State, { storm: typeof orderHost }>({
  id: "storm-chat-order-scheduled",
  description:
    "with tear choosing the order of the server's fibers, an agent reads a window's messages in the order the chat shows them",
  maxSteps: 4,
  concurrency: 2,
  hosts: { storm: orderHost },
  state: () => ({ texts: 0 }),
  choices: (w): Array<Choice<Act>> => [
    choice<Act>({ op: "send", text: `from tab A ${w.state.texts + 1}`, key: keyNumbered(w.state.texts * 2 + 1) }),
    choice<Act>({ op: "send", text: `from tab B ${w.state.texts + 1}`, key: keyNumbered(w.state.texts * 2 + 2) })
  ],
  act(w, action) {
    w.state.texts += 1
    w.hosts.storm.send(action)
  },
  check(w) {
    const { inChat, agentRead: read } = w.snapshots.storm

    expect(read, "agent-reads-in-chat-order").toEqual(inChat)
  }
})
