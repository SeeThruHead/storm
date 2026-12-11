import { BunFileSystem } from "@effect/platform-bun"
import { assert, describe, it } from "@effect/vitest"
import type { Sample } from "@storm/framework/Figures.ts"
import * as Performance from "@storm/framework/Performance.ts"
import { NodeActor } from "@storm/kernel/Actor.ts"
import { owner } from "@storm/kernel/Actor.testing.ts"
import { NodeName } from "@storm/kernel/Ids.ts"
import { start } from "@storm/primitives/Fact.ts"
import { FactLog, FirstWriteRetry } from "@storm/primitives/FactLog.ts"
import { Outage, forever, withOutage } from "@storm/primitives/FactLog.testing.ts"
import type { NewFact } from "@storm/primitives/Fact.ts"
import { EditMade, MappingSet, editMadeKind, mappingSetKind } from "./GraphFacts.ts"
import { FactLogRepo } from "@storm/primitives/FactLogRepo.ts"
import { Deferred, Duration, Effect, FileSystem, Layer, Option, Ref, Schedule, Schema, Stream, Fiber } from "effect"
import type { DeliveryTries } from "./TriesRepo.ts"
import type { MessageStorage, Runners, Sharding } from "effect/cluster"
import { SecureRandom } from "effect/crypto"
import { Definition, EdgeKind, Level, Node, Processes, Role } from "./Definition.ts"
import type { Edge, Mapping, NodeKind } from "./Definition.ts"
import { Edit } from "./Edit.ts"
import { Flow as FlowSchema, isFlow } from "./Flow.ts"
import type { Flow } from "./Flow.ts"
import { Graph } from "./Graph.ts"

const lead = NodeActor.make({ node: NodeName.make("storm-lead") })

import { Network, maxAttempts } from "./Network.ts"
import { NodeKinds, room } from "./NodeKind.ts"
import type { Behaviour, Message } from "./NodeKind.ts"
import { hops } from "./Route.ts"
import * as Queue from "./Queue.ts"
import { GraphNode } from "./Mailbox.ts"
import * as MailboxRepo from "./MailboxRepo.ts"
import * as Runtime from "./Runtime.ts"

const node = (name: string) => NodeName.make(name)

const processes = Schema.decodeSync(Processes)({
  fallback: "pm-preset",
  known: { "pm-preset": { name: "pm-preset", display: "PM", roles: ["PM"], chat: "PM", board: [], who: "Who" } }
})

const mapping: Mapping = { name: "none", rules: [] }

const slowness = Duration.millis(300)

const preset = Schema.decodeSync(Definition)({
  nodes: {
    shane: Node.cases.Human.make({ display: "Shane" }),
    storm: Node.cases.Group.make({ display: "Storm", level: Level.make("slice"), boundary: "home" })
  },
  edges: []
})

const ring = Schema.decodeSync(Definition)({
  nodes: {
    x: Node.cases.Agent.make({ role: Role.make("worker") }),
    y: Node.cases.Agent.make({ role: Role.make("worker") }),
    r1: Node.cases.Channel.make({ display: "one" }),
    r2: Node.cases.Channel.make({ display: "two" }),
    r3: Node.cases.Channel.make({ display: "three" })
  },
  edges: [
    { kind: "talks", from: "x", to: "r1" },
    { kind: "talks", from: "y", to: "r1" },
    { kind: "talks", from: "r1", to: "r2" },
    { kind: "talks", from: "r2", to: "r3" },
    { kind: "talks", from: "r3", to: "r1" }
  ]
})

const kinds: ReadonlyArray<NodeKind> = [
  "Human",
  "Group",
  "Agent",
  "Pool",
  "Queue",
  "Machine",
  "Schedule",
  "Terminal",
  "Window"
]

const recording = (seen: Ref.Ref<ReadonlyArray<Message>>): Behaviour => ({
  receive: (_, message) => Ref.update(seen, (messages) => [...messages, { ...message }])
})

const recordingRoom = (seen: Ref.Ref<ReadonlyArray<Message>>): Behaviour => ({
  receive: (context, message) =>
    Effect.andThen(room.receive(context, message), recording(seen).receive(context, message))
})

const everyKind = (seen: Ref.Ref<ReadonlyArray<Message>>, overrides: Partial<Record<NodeKind, Behaviour>> = {}) =>
  NodeKinds.layer({
    ...Object.fromEntries(kinds.map((kind) => [kind, recording(seen)])),
    Channel: recordingRoom(seen),
    ...overrides
  })

const editMadeOf = Schema.decodeUnknownOption(Schema.toCodecJson(EditMade))
const mappingSetOf = Schema.decodeUnknownOption(Schema.toCodecJson(MappingSet))
const flowOf = Schema.decodeUnknownOption(Schema.toCodecJson(FlowSchema))

const factsIn = (filename: string) => FactLog.layer([]).pipe(Layer.provide(FactLogRepo.sqlite(filename)))

const storm = <E>(
  graph: Definition,
  cluster: Layer.Layer<
    Sharding.Sharding | Runners.Runners | MessageStorage.MessageStorage | DeliveryTries,
    E,
    FactLog | SecureRandom.SecureRandom
  >,
  facts: string,
  behaviours: Layer.Layer<NodeKinds>
) =>
  Runtime.layer({ graph, owner: node("shane"), mapping, processes }).pipe(
    Layer.provide(behaviours),
    Layer.provideMerge(cluster),
    Layer.provideMerge(factsIn(facts)),
    Layer.provide(SecureRandom.layerWebCrypto)
  )

const quickRetry = { times: 2, first: Duration.millis(1) }

const isLetterOpened = Schema.is(Schema.TaggedStruct("LetterOpened", {}))

const opensALetter = (facts: ReadonlyArray<NewFact>) => facts.some((fact) => isLetterOpened(fact.data))

const isMessageSent = Schema.is(Schema.TaggedStruct("MessageSent", {}))

const recordsASend = (facts: ReadonlyArray<NewFact>) => facts.some((fact) => isMessageSent(fact.data))

const stormWithOutage = (graph: Definition, behaviours: Layer.Layer<NodeKinds>) =>
  Runtime.layer({ graph, owner: node("shane"), mapping, processes }).pipe(
    Layer.provide(behaviours),
    Layer.provideMerge(MailboxRepo.memory),
    Layer.provideMerge(withOutage.pipe(Layer.provide(factsIn(":memory:")))),
    Layer.provide(SecureRandom.layerWebCrypto),
    Layer.provideMerge(Layer.succeed(FirstWriteRetry, quickRetry))
  )

const until = <A, R>(read: Effect.Effect<A, never, R>, done: (value: A) => boolean) =>
  read.pipe(
    Effect.repeat({ until: done, schedule: Schedule.spaced(Duration.millis(10)) }),
    Effect.timeout(Duration.seconds(5))
  )

const flowCount = Effect.fnUntraced(function* (tag: Flow["_tag"]) {
  const log = yield* FactLog
  const facts = yield* log.after(start, Number.MAX_SAFE_INTEGER).pipe(Effect.orDie)

  return facts.filter(isFlow).filter((fact) => Schema.is(Schema.TaggedStruct(tag, {}))(fact.data)).length
})

const sentCount = flowCount("MessageSent")

const outletOf = Effect.fnUntraced(function* (from: string, to: string) {
  const network = yield* Network
  const outlets = yield* network.contextFor(node(from)).outlets

  return yield* Effect.fromNullishOr(outlets.find((outlet) => outlet.to === node(to)))
})

const sendVia = (from: string, to: string, text: string) =>
  Effect.flatMap(outletOf(from, to), (outlet) => outlet.send(text))

const firstFlow = Effect.fnUntraced(function* (tag: Flow["_tag"]) {
  const graph = yield* Graph

  const watching = yield* graph.flow.pipe(
    Stream.filter(FlowSchema.isAnyOf([tag])),
    Stream.take(1),
    Stream.runCollect,
    Effect.forkChild
  )

  yield* Effect.yieldNow

  return watching
})

describe("Graph runtime", () => {
  it.live(
    "a message sent through an outlet reaches the receiver with its sender and edge, and the flow records it",
    () =>
      Effect.gen(function* () {
        const seen = yield* Ref.make<ReadonlyArray<Message>>([])
        yield* Effect.gen(function* () {
          const flowing = yield* firstFlow("MessageSent")
          const sent = yield* sendVia("storm-window", "storm-pm", "plan the week")
          const received = yield* until(Ref.get(seen), (messages) => messages.length > 0)
          const flowed = yield* Fiber.join(flowing)

          assert.deepStrictEqual(received, [sent])
          assert.strictEqual(sent.along, "talks")
          assert.deepStrictEqual(
            Array.from(flowed).map((flow) => FlowSchema.isAnyOf(["MessageSent"])(flow) && { to: flow.to, id: flow.id }),
            [{ to: node("storm-pm"), id: sent.id }]
          )
        }).pipe(Effect.provide(storm(preset, MailboxRepo.memory, ":memory:", everyKind(seen))))
      })
  )

  it.live("hands back NoOutlet from an outlet whose edge was cut, and delivers nothing", () =>
    Effect.gen(function* () {
      const seen = yield* Ref.make<ReadonlyArray<Message>>([])
      yield* Effect.gen(function* () {
        const graph = yield* Graph
        const outlet = yield* outletOf("storm-window", "storm-pm")
        yield* graph.apply(
          Edit.cases.Cut.make({ edge: { kind: "talks", from: node("storm-window"), to: node("storm-pm") } }),
          owner
        )
        const refused = yield* Effect.flip(outlet.send("still there?"))
        const sent = yield* sentCount
        const outlets = yield* outletOf("storm-window", "storm-pm").pipe(Effect.option)

        assert.strictEqual(refused._tag, "NoOutlet")
        assert.strictEqual(sent, 0)
        assert.isTrue(Option.isNone(outlets))
      }).pipe(Effect.provide(storm(preset, MailboxRepo.memory, ":memory:", everyKind(seen))))
    })
  )

  it.live("signs each edit and each new mapping in the fact log with the actor who made it", () =>
    Effect.gen(function* () {
      const seen = yield* Ref.make<ReadonlyArray<Message>>([])
      const editor = NodeActor.make({ node: node("storm-editor") })

      const signers = yield* Effect.gen(function* () {
        const graph = yield* Graph
        const log = yield* FactLog
        yield* graph.apply(
          Edit.cases.Cut.make({ edge: { kind: "talks", from: node("storm-window"), to: node("storm-pm") } }),
          editor
        )
        const placed = yield* graph.mapping
        yield* graph.setMapping(placed, editor)
        const facts = yield* log.after(start, Number.MAX_SAFE_INTEGER).pipe(Effect.orDie)

        return facts
          .filter((fact) => fact.kind === editMadeKind)
          .flatMap((fact) => Option.toArray(editMadeOf(fact.data)))
          .map((made) => made.by)
          .concat(
            facts
              .filter((fact) => fact.kind === mappingSetKind)
              .flatMap((fact) => Option.toArray(mappingSetOf(fact.data)))
              .map((set) => set.by)
          )
      }).pipe(Effect.provide(storm(preset, MailboxRepo.memory, ":memory:", everyKind(seen))))

      assert.deepStrictEqual(signers, [editor, editor])
    })
  )

  it.live("gives up on a message after three failed attempts and records it in the flow", () =>
    Effect.gen(function* () {
      const seen = yield* Ref.make<ReadonlyArray<Message>>([])
      const tries = yield* Ref.make(0)

      const breaking: Behaviour = {
        receive: () =>
          Effect.andThen(
            Ref.update(tries, (count) => count + 1),
            Effect.die("the session broke")
          )
      }

      yield* Effect.gen(function* () {
        const deadLetters = yield* firstFlow("MessageDeadLettered")
        yield* sendVia("storm-window", "storm-pm", "this breaks every time")
        const flowed = yield* Fiber.join(deadLetters).pipe(Effect.timeout(Duration.seconds(10)))
        const attempted = yield* Ref.get(tries)

        assert.strictEqual(attempted, maxAttempts)
        assert.deepStrictEqual(
          Array.from(flowed).map((flow) => FlowSchema.isAnyOf(["MessageDeadLettered"])(flow) && flow.attempts),
          [maxAttempts]
        )
      }).pipe(Effect.provide(storm(preset, MailboxRepo.memory, ":memory:", everyKind(seen, { Agent: breaking }))))
    })
  )

  const parkedAttempts = Effect.gen(function* () {
    const log = yield* FactLog
    const facts = yield* log.after(start, Number.MAX_SAFE_INTEGER).pipe(Effect.orDie)

    return facts
      .filter(isFlow)
      .flatMap((fact) => Option.toArray(flowOf(fact.data)))
      .flatMap((flow) => (FlowSchema.isAnyOf(["MessageDeadLettered"])(flow) ? [flow.attempts] : []))
  })

  const openedLetters = Effect.gen(function* () {
    const log = yield* FactLog
    const facts = yield* log.after(start, Number.MAX_SAFE_INTEGER).pipe(Effect.orDie)

    return facts
      .filter(isFlow)
      .flatMap((fact) => Option.toArray(flowOf(fact.data)))
      .flatMap((flow) => (FlowSchema.isAnyOf(["LetterOpened"])(flow) ? [flow.id] : []))
  })

  const restartedAfter = (receivedBefore: number) =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const directory = yield* fs.makeTempDirectoryScoped()
      const facts = `${directory}/facts.db`
      const cluster = `${directory}/cluster.db`
      const seen = yield* Ref.make<ReadonlyArray<Message>>([])
      const received = yield* Ref.make(0)

      const breaking = everyKind(seen, {
        Agent: {
          receive: () =>
            Effect.andThen(
              Ref.update(received, (count) => count + 1),
              Effect.die("it broke")
            )
        }
      })

      yield* Effect.gen(function* () {
        yield* sendVia("storm-window", "storm-pm", "this breaks every time")
        yield* until(Ref.get(received), (count) => count >= receivedBefore)
      }).pipe(Effect.provide(storm(preset, MailboxRepo.sqlite(cluster), facts, breaking)))

      const parked = yield* until(parkedAttempts, (attempts) => attempts.length > 0).pipe(
        Effect.provide(storm(preset, MailboxRepo.sqlite(cluster), facts, breaking))
      )

      const total = yield* Ref.get(received)

      assert.deepStrictEqual(parked, [maxAttempts])
      assert.isAtMost(total, maxAttempts)
    }).pipe(Effect.scoped, Effect.provide(BunFileSystem.layer))

  it.live(
    "a fact-log outage that outlasts three deliveries parks nothing, and the letter is opened on the record before it is read",
    () =>
      Effect.gen(function* () {
        const seen = yield* Ref.make<ReadonlyArray<Message>>([])
        const writesPerDelivery = quickRetry.times + 1
        yield* Effect.gen(function* () {
          yield* Outage.use((down) => down.failNext(writesPerDelivery * (maxAttempts + 1), opensALetter))
          const sent = yield* sendVia("storm-window", "storm-pm", "read me after the outage")
          const received = yield* until(Ref.get(seen), (messages) => messages.length > 0)
          const parked = yield* parkedAttempts
          const opened = yield* openedLetters

          assert.deepStrictEqual(
            received.map((message) => message.text),
            ["read me after the outage"]
          )
          assert.deepStrictEqual(parked, [])
          assert.deepStrictEqual(opened, [sent.id])
        }).pipe(Effect.provide(stormWithOutage(preset, everyKind(seen))))
      })
  )

  it.live("a hop is in flight until its letter is opened on the record, and arrives the moment it is", () =>
    Effect.gen(function* () {
      const seen = yield* Ref.make<ReadonlyArray<Message>>([])
      const hopName = "storm-window to storm-pm"
      const hopsIn = (samples: ReadonlyArray<Sample>) => samples.filter((sample) => sample.name === hopName).length
      yield* Effect.gen(function* () {
        const recorder = yield* Effect.service(Performance.Performance)
        yield* Outage.use((down) => down.failNext(forever, opensALetter))
        yield* sendVia("storm-window", "storm-pm", "opened later")
        yield* Effect.sleep(Duration.millis(300))
        const unopened = yield* recorder.samplesFrom(0)
        const openedDuringOutage = yield* openedLetters
        yield* Outage.use((down) => down.recover)
        yield* until(Ref.get(seen), (messages) => messages.length > 0)
        const opened = yield* recorder.samplesFrom(0)

        assert.deepStrictEqual(openedDuringOutage, [])
        assert.deepStrictEqual([hopsIn(unopened.inFlight ?? []), hopsIn(unopened.samples)], [1, 0])
        assert.deepStrictEqual([hopsIn(opened.inFlight ?? []), hopsIn(opened.samples)], [0, 1])
      }).pipe(Effect.provide(stormWithOutage(preset, everyKind(seen)).pipe(Layer.provideMerge(Performance.layer))))
    })
  )

  it.live("a message whose sending the fact log never records is refused and reaches no one", () =>
    Effect.gen(function* () {
      const seen = yield* Ref.make<ReadonlyArray<Message>>([])
      yield* Effect.gen(function* () {
        yield* Outage.use((down) => down.failNext(forever, recordsASend))
        const refused = yield* Effect.flip(sendVia("storm-window", "storm-pm", "never recorded"))
        yield* Effect.sleep(slowness)
        const received = yield* Ref.get(seen)

        assert.strictEqual(refused._tag, "FactUnrecorded")
        assert.deepStrictEqual(received, [])
      }).pipe(Effect.provide(stormWithOutage(preset, everyKind(seen))))
    })
  )

  it.live("delivering the same message twice hands it to its receiver once", () =>
    Effect.gen(function* () {
      const seen = yield* Ref.make<ReadonlyArray<Message>>([])
      yield* Effect.gen(function* () {
        const sent = yield* sendVia("storm-window", "storm-pm", "only once")
        yield* until(Ref.get(seen), (messages) => messages.length > 0)
        const clientFor = yield* GraphNode.client
        yield* clientFor(sent.to).Deliver(sent, { discard: true })
        yield* Effect.sleep(slowness)
        const received = yield* Ref.get(seen)

        assert.deepStrictEqual(
          received.map((message) => message.id),
          [sent.id]
        )
      }).pipe(Effect.provide(storm(preset, MailboxRepo.memory, ":memory:", everyKind(seen))))
    })
  )

  it.live("carries a message's try count across a restart after one try, and gives up at the same count", () =>
    restartedAfter(1)
  )

  it.live("carries a message's try count across a restart after two tries, and gives up at the same count", () =>
    restartedAfter(2)
  )

  it.live("keeps a given-up message parked with its id, resends it once, and refuses to resend it twice", () =>
    Effect.gen(function* () {
      const seen = yield* Ref.make<ReadonlyArray<Message>>([])
      const tries = yield* Ref.make(0)

      const flaky: Behaviour = {
        receive: (context, message) =>
          Effect.flatMap(
            Ref.updateAndGet(tries, (count) => count + 1),
            (count) =>
              count <= maxAttempts ? Effect.die("the session broke") : recording(seen).receive(context, message)
          )
      }

      yield* Effect.gen(function* () {
        const network = yield* Network
        const deadLetters = yield* firstFlow("MessageDeadLettered")
        const sent = yield* sendVia("storm-window", "storm-pm", "try me again later")
        yield* Fiber.join(deadLetters).pipe(Effect.timeout(Duration.seconds(10)))
        const resent = yield* network.resend(sent.id)
        const received = yield* until(Ref.get(seen), (messages) => messages.length > 0)
        const again = yield* Effect.flip(network.resend(sent.id))

        assert.deepStrictEqual(resent, { ...sent, resent: 1 })
        assert.deepStrictEqual(received, [{ ...sent, resent: 1 }])
        assert.strictEqual(again._tag, "NotParked")
      }).pipe(Effect.provide(storm(preset, MailboxRepo.memory, ":memory:", everyKind(seen, { Agent: flaky }))))
    })
  )

  it.live("a room passes a post to every member except the one who posted", () =>
    Effect.gen(function* () {
      const seen = yield* Ref.make<ReadonlyArray<Message>>([])
      yield* Effect.gen(function* () {
        yield* sendVia("storm-pm", "storm-room", "standup in five")
        const received = yield* until(Ref.get(seen), (messages) => messages.length >= 3)

        assert.sameMembers(
          received.filter((message) => message.from === node("storm-room")).map((message) => message.to),
          [node("storm-lead"), node("storm-workers")]
        )
      }).pipe(Effect.provide(storm(preset, MailboxRepo.memory, ":memory:", everyKind(seen))))
    })
  )

  it.live("a room never passes a post on to another room, so a post cannot circle a ring of rooms", () =>
    Effect.gen(function* () {
      const seen = yield* Ref.make<ReadonlyArray<Message>>([])
      yield* Effect.gen(function* () {
        yield* sendVia("x", "r1", "hello rooms")
        yield* until(Ref.get(seen), (messages) => messages.length >= 2)
        yield* Effect.sleep(Duration.millis(200))
        const received = yield* Ref.get(seen)

        assert.sameMembers(
          received.map((message) => message.to),
          [node("r1"), node("y")]
        )
      }).pipe(Effect.provide(storm(ring, MailboxRepo.memory, ":memory:", everyKind(seen))))
    })
  )

  it.live("a window sends only where its edges go, signed by whoever typed it, and nowhere once the edge is cut", () =>
    Effect.gen(function* () {
      const seen = yield* Ref.make<ReadonlyArray<Message>>([])
      yield* Effect.gen(function* () {
        const graph = yield* Graph
        const window = node("storm-window")
        const sent = yield* graph.sendFromWindow(window, "can the sidebar ship today?", lead)
        const received = yield* until(Ref.get(seen), (messages) => messages.length >= 1)
        const notWindow = yield* Effect.flip(graph.sendFromWindow(node("storm-pm"), "hello", lead))
        yield* graph.apply(Edit.cases.Cut.make({ edge: { kind: "talks", from: window, to: node("storm-pm") } }), owner)
        const cut = yield* Effect.flip(graph.sendFromWindow(window, "still there?", lead))

        assert.deepStrictEqual(
          sent.map((message) => [message.from, message.to, message.along]),
          [[window, node("storm-pm"), "talks"]]
        )
        assert.deepStrictEqual(
          received.map((message) => message.id),
          sent.map((message) => message.id)
        )
        assert.deepStrictEqual(
          received.map((message) => message.sender),
          [lead]
        )
        assert.strictEqual(notWindow._tag, "NotAWindow")
        assert.strictEqual(cut._tag, "Unconnected")
      }).pipe(Effect.provide(storm(preset, MailboxRepo.memory, ":memory:", everyKind(seen))))
    })
  )

  it.live("a window sends to one named node only along its own edge, and refuses a node it has no edge to", () =>
    Effect.gen(function* () {
      const seen = yield* Ref.make<ReadonlyArray<Message>>([])
      yield* Effect.gen(function* () {
        const graph = yield* Graph
        const window = node("storm-window")
        const sent = yield* graph.sendFromWindowTo(window, node("storm-pm"), "your earlier question: yes", lead)
        const received = yield* until(Ref.get(seen), (messages) => messages.length >= 1)
        const elsewhere = yield* Effect.flip(graph.sendFromWindowTo(window, node("storm-lead"), "hello", lead))
        const notWindow = yield* Effect.flip(graph.sendFromWindowTo(node("storm-pm"), window, "hello", lead))

        assert.deepStrictEqual(
          [sent.from, sent.to, sent.text],
          [window, node("storm-pm"), "your earlier question: yes"]
        )
        assert.deepStrictEqual(
          received.map((message) => message.id),
          [sent.id]
        )
        assert.strictEqual(elsewhere._tag, "Unconnected")
        assert.strictEqual(notWindow._tag, "NotAWindow")
      }).pipe(Effect.provide(storm(preset, MailboxRepo.memory, ":memory:", everyKind(seen))))
    })
  )

  it.live("a queue hands each item the lead fed it to exactly one of many concurrent takers", () =>
    Effect.gen(function* () {
      const seen = yield* Ref.make<ReadonlyArray<Message>>([])
      yield* Effect.gen(function* () {
        const feed = yield* outletOf("storm-lead", "storm-queue")
        const pull = yield* outletOf("storm-workers", "storm-queue")
        const take = yield* Effect.fromNullishOr(pull.take)
        const fed = yield* Effect.forEach(["one", "two", "three"], (text) => feed.send(text))
        yield* until(flowCount("ItemEnqueued"), (count) => count >= fed.length)

        const claims = yield* Effect.all(
          Array.from({ length: 6 }, () => take()),
          { concurrency: "unbounded" }
        )

        const claimed = claims.flatMap(Option.toArray).map((item) => item.id)

        assert.isUndefined(feed.take)
        assert.sameMembers(
          claimed,
          fed.map((message) => message.id)
        )
        assert.strictEqual(new Set(claimed).size, claimed.length)
        const log = yield* FactLog
        const state = yield* log.state(Queue.queues).pipe(Effect.orDie)
        assert.deepStrictEqual(
          Queue.entriesIn(state, NodeName.make("storm-queue")).map((entry) => [entry._tag, entry.item.id]),
          fed.map((message) => ["Held", message.id])
        )
      }).pipe(Effect.provide(storm(preset, MailboxRepo.memory, ":memory:", everyKind(seen))))
    })
  )

  const fedQueue = Effect.gen(function* () {
    const feed = yield* outletOf("storm-lead", "storm-queue")
    const fed = yield* Effect.forEach(["first", "second"], (text) => feed.send(text))
    yield* until(flowCount("ItemEnqueued"), (count) => count >= fed.length)

    return fed
  })

  const releasedFlows = Effect.gen(function* () {
    const log = yield* FactLog
    const facts = yield* log.after(start, Number.MAX_SAFE_INTEGER).pipe(Effect.orDie)

    return facts
      .filter(isFlow)
      .flatMap((fact) => Option.toArray(flowOf(fact.data)))
      .flatMap((flow) => (FlowSchema.isAnyOf(["ItemReleased"])(flow) ? [[flow.holder, flow.by, flow.item]] : []))
  })

  const queueNode = node("storm-queue")

  const shortLeaseQueue = Schema.decodeSync(Schema.fromJsonString(Node))(
    `{"_tag":"Queue","display":"Queue","lease":"300 millis"}`
  )

  it.live("a holder puts its item back for the next taker, and anyone else but the owner is refused", () =>
    Effect.gen(function* () {
      const seen = yield* Ref.make<ReadonlyArray<Message>>([])
      yield* Effect.gen(function* () {
        const network = yield* Network
        const fed = yield* fedQueue
        const held = yield* network.takeNext(queueNode, node("worker-1")).pipe(Effect.flatMap(Effect.fromOption))
        const refused = yield* Effect.flip(network.release(queueNode, held.id, node("worker-2")))
        yield* network.release(queueNode, held.id, node("worker-1"))
        const again = yield* network.takeNext(queueNode, node("worker-2")).pipe(Effect.flatMap(Effect.fromOption))
        yield* network.release(queueNode, again.id, node("shane"))
        const third = yield* network.takeNext(queueNode, node("worker-1")).pipe(Effect.flatMap(Effect.fromOption))

        const twice = yield* Effect.flip(
          network
            .release(queueNode, held.id, node("worker-1"))
            .pipe(Effect.andThen(network.release(queueNode, held.id, node("worker-1"))))
        )

        const trail = yield* releasedFlows

        assert.strictEqual(held.id, fed[0]?.id)
        assert.strictEqual(refused._tag, "NotHolder")
        assert.deepStrictEqual([again.id, third.id], [held.id, held.id])
        assert.strictEqual(twice._tag, "NotHolder")
        assert.deepStrictEqual(trail, [
          ["worker-1", "worker-1", "first"],
          ["worker-2", "shane", "first"],
          ["worker-1", "worker-1", "first"]
        ])
      }).pipe(Effect.provide(storm(preset, MailboxRepo.memory, ":memory:", everyKind(seen))))
    })
  )

  it.live("an item taken from a queue with a lease goes back to the next taker when its holder writes nothing", () =>
    Effect.gen(function* () {
      const seen = yield* Ref.make<ReadonlyArray<Message>>([])
      yield* Effect.gen(function* () {
        const network = yield* Network
        const graph = yield* Graph
        const log = yield* FactLog
        yield* graph.apply(Edit.cases.ChangeNode.make({ name: queueNode, node: shortLeaseQueue }), owner)
        yield* fedQueue
        const held = yield* network.takeNext(queueNode, node("worker-1")).pipe(Effect.flatMap(Effect.fromOption))
        yield* until(log.state(Queue.queues).pipe(Effect.orDie), (state) =>
          Option.isNone(Queue.holdOf(state, queueNode, held.id))
        )
        const next = yield* network.takeNext(queueNode, node("worker-2")).pipe(Effect.flatMap(Effect.fromOption))
        const trail = yield* releasedFlows

        assert.strictEqual(next.id, held.id)
        assert.deepStrictEqual(trail, [["worker-1", "storm-queue", "first"]])
      }).pipe(Effect.provide(storm(preset, MailboxRepo.memory, ":memory:", everyKind(seen))))
    })
  )

  it.live("an item held by a node that is removed goes back to the queue for the next taker", () =>
    Effect.gen(function* () {
      const seen = yield* Ref.make<ReadonlyArray<Message>>([])
      yield* Effect.gen(function* () {
        const network = yield* Network
        const graph = yield* Graph
        yield* fedQueue
        const held = yield* network.takeNext(queueNode, node("storm-lead")).pipe(Effect.flatMap(Effect.fromOption))
        yield* graph.apply(Edit.cases.RemoveNode.make({ name: node("storm-lead") }), owner)
        const next = yield* network.takeNext(queueNode, node("worker-2")).pipe(Effect.flatMap(Effect.fromOption))

        assert.strictEqual(next.id, held.id)
      }).pipe(Effect.provide(storm(preset, MailboxRepo.memory, ":memory:", everyKind(seen))))
    })
  )

  it.live("keeps queued items across a restart, and an item taken before it does not come back", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const directory = yield* fs.makeTempDirectoryScoped()
      const facts = `${directory}/facts.db`
      const cluster = `${directory}/cluster.db`
      const seen = yield* Ref.make<ReadonlyArray<Message>>([])

      const first = yield* Effect.gen(function* () {
        const feed = yield* outletOf("storm-lead", "storm-queue")
        const pull = yield* outletOf("storm-workers", "storm-queue")
        const take = yield* Effect.fromNullishOr(pull.take)
        const fed = yield* Effect.forEach(["first", "second"], (text) => feed.send(text))
        yield* until(flowCount("ItemEnqueued"), (count) => count >= fed.length)
        const claim = yield* take()

        return { fed, claim }
      }).pipe(Effect.provide(storm(preset, MailboxRepo.sqlite(cluster), facts, everyKind(seen))))

      const after = yield* Effect.gen(function* () {
        const pull = yield* outletOf("storm-workers", "storm-queue")
        const take = yield* Effect.fromNullishOr(pull.take)
        const claim = yield* take()
        const empty = yield* take()

        return { claim, empty }
      }).pipe(Effect.provide(storm(preset, MailboxRepo.sqlite(cluster), facts, everyKind(seen))))

      assert.deepStrictEqual(
        Option.map(first.claim, (item) => item.text),
        Option.some("first")
      )
      assert.deepStrictEqual(
        Option.map(after.claim, (item) => item.text),
        Option.some("second")
      )
      assert.isTrue(Option.isNone(after.empty))
    }).pipe(Effect.scoped, Effect.provide(BunFileSystem.layer))
  )

  it.live("keeps edits and holds an unhandled mailbox message across a restart", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const directory = yield* fs.makeTempDirectoryScoped()
      const facts = `${directory}/facts.db`
      const cluster = `${directory}/cluster.db`
      const firstSeen = yield* Ref.make<ReadonlyArray<Message>>([])
      const holding = yield* Deferred.make<Message>()
      const edge: Edge = { kind: "talks", from: node("storm-window"), to: node("storm-lead") }

      const sent = yield* Effect.gen(function* () {
        const graph = yield* Graph
        yield* graph.apply(Edit.cases.Connect.make({ edge }), owner)
        const message = yield* sendVia("storm-window", "storm-lead", "are you there")
        yield* Deferred.await(holding)

        return message
      }).pipe(
        Effect.provide(
          storm(
            preset,
            MailboxRepo.sqlite(cluster),
            facts,
            everyKind(firstSeen, {
              Agent: { receive: (_, message) => Effect.andThen(Deferred.succeed(holding, message), Effect.never) }
            })
          )
        )
      )

      const secondSeen = yield* Ref.make<ReadonlyArray<Message>>([])

      const after = yield* Effect.gen(function* () {
        const graph = yield* Graph
        const received = yield* until(Ref.get(secondSeen), (messages) => messages.length > 0)
        const definition = yield* graph.definition

        return { received, definition }
      }).pipe(Effect.provide(storm(preset, MailboxRepo.sqlite(cluster), facts, everyKind(secondSeen))))

      assert.deepStrictEqual(after.received, [sent])
      assert.deepInclude(after.definition.edges, edge)
    }).pipe(Effect.scoped, Effect.provide(BunFileSystem.layer))
  )
})

const pool = ["a", "b", "c", "d", "e"] as const
const Name = Schema.Literals(pool)
const Kind = Schema.Literals(["Agent", "Channel", "Queue", "Human"])
const GenEdge = Schema.Struct({ kind: EdgeKind, from: Name, to: Name })
const Pick = Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 50 }))

const Op = Schema.Union([
  Schema.TaggedStruct("Send", { index: Pick, stale: Schema.Boolean }),
  Schema.TaggedStruct("Connect", { edge: GenEdge }),
  Schema.TaggedStruct("CutOne", { index: Pick }),
  Schema.TaggedStruct("RemoveNode", { name: Name })
]).pipe(Schema.toTaggedUnion("_tag"))

const nodeOf = (kind: typeof Kind.Type): Node => {
  switch (kind) {
    case "Agent":
      return Schema.decodeSync(Node)(Node.cases.Agent.make({ role: Role.make("worker") }))
    case "Channel":
      return Node.cases.Channel.make({ display: "room" })
    case "Queue":
      return Node.cases.Queue.make({ display: "queue" })
    case "Human":
      return Node.cases.Human.make({ display: "someone" })
  }
}

const sameEdge = (left: Edge, right: Edge): boolean =>
  left.kind === right.kind && left.from === right.from && left.to === right.to

const toEdge = (edge: typeof GenEdge.Type): Edge => ({ kind: edge.kind, from: node(edge.from), to: node(edge.to) })

const generated = (picked: ReadonlyArray<typeof Kind.Type>, edges: ReadonlyArray<typeof GenEdge.Type>): Definition => {
  const named = Object.fromEntries(picked.map((kind, index) => [pool[index] ?? "a", nodeOf(kind)]))
  const wired = edges.map(toEdge).filter((edge) => Object.hasOwn(named, edge.from) && Object.hasOwn(named, edge.to))

  return {
    nodes: named,
    edges: wired.filter((edge, index) => wired.findIndex((other) => sameEdge(edge, other)) === index)
  }
}

const allowedIn =
  (message: Message) =>
  (definition: Definition): boolean =>
    hops(definition, message.from).some((hop) => hop.to === message.to && hop.along === message.along)

const pickAt = <A>(items: ReadonlyArray<A>, index: number): A | undefined => items[index % Math.max(items.length, 1)]

const outletsAt = Effect.fnUntraced(function* (definition: Definition) {
  const network = yield* Network
  const names = Object.keys(definition.nodes).map(node)
  const each = yield* Effect.forEach(names, (name) => network.contextFor(name).outlets)

  return each.flat()
})

type EditOp = Exclude<typeof Op.Type, typeof Op.cases.Send.Type>

const isSend = Op.isAnyOf(["Send"])

const cutAt = (current: Definition, index: number): Edit | undefined => {
  const edge = pickAt(current.edges, index)

  return edge === undefined ? undefined : Edit.cases.Cut.make({ edge })
}

const changeFor = (op: EditOp, current: Definition): Edit | undefined =>
  Op.match(op, {
    Connect: (connect): Edit | undefined => Edit.cases.Connect.make({ edge: toEdge(connect.edge) }),
    RemoveNode: (remove) => Edit.cases.RemoveNode.make({ name: node(remove.name) }),
    CutOne: (cut) => cutAt(current, cut.index),
    Send: () => undefined
  })

type Sent = { readonly message: Message; readonly when: Definition }

describe("Graph runtime law", () => {
  it.live.prop(
    "no message reaches a node without an edge from its sender, through room fan-out, stale outlets and edits mid-run",
    {
      kinds: Schema.Tuple([Kind, Kind, Kind, Kind, Kind]),
      edges: Schema.Array(GenEdge).check(Schema.isMinLength(4)),
      ops: Schema.Array(Op).check(Schema.isMinLength(8))
    },
    Effect.fnUntraced(function* ({ kinds: picked, edges, ops }) {
      const seen = yield* Ref.make<ReadonlyArray<Message>>([])
      const graph = generated(picked, edges)

      yield* Effect.gen(function* () {
        const live = yield* Graph
        const first = yield* live.definition
        const stale = yield* outletsAt(first)
        const definitions = yield* Ref.make<ReadonlyArray<Definition>>([first])
        const direct = yield* Ref.make<ReadonlyArray<Sent>>([])

        const send = Effect.fnUntraced(function* (index: number, useStale: boolean) {
          const when = yield* live.definition
          const fresh = yield* outletsAt(when)
          const outlet = pickAt(useStale ? stale : fresh, index)

          if (outlet === undefined) return
          const sent = yield* Effect.option(outlet.send("hello"))
          yield* Ref.update(direct, (all) => [
            ...all,
            ...Option.toArray(Option.map(sent, (message) => ({ message, when })))
          ])
        })

        const edit = Effect.fnUntraced(function* (op: EditOp) {
          const current = yield* live.definition
          const change = changeFor(op, current)

          if (change === undefined) return
          const next = yield* Effect.option(live.apply(change, owner))
          yield* Ref.update(definitions, (all) => [...all, ...Option.toArray(next)])
        })

        yield* Effect.forEach(ops, (op) => (isSend(op) ? send(op.index, op.stale) : edit(op)))

        const sentTotal = yield* sentCount
        const handled = Effect.all({ recorded: Ref.get(seen), enqueued: flowCount("ItemEnqueued") })

        const { recorded: received } = yield* until(
          handled,
          ({ recorded, enqueued }) => recorded.length + enqueued >= sentTotal
        )

        const history = yield* Ref.get(definitions)
        const sentDirectly = yield* Ref.get(direct)

        sentDirectly.forEach(({ message, when }) => assert.isTrue(allowedIn(message)(when)))
        received.forEach((message) => assert.isTrue(history.some(allowedIn(message))))
      }).pipe(Effect.provide(storm(graph, MailboxRepo.memory, ":memory:", everyKind(seen))))
    }),
    { timeout: 60_000, arbitrary: { runs: 50 } }
  )

  it.live(
    "measures how long each message waits before its node takes it, so a slow node shows in its edge's figure",
    () =>
      Effect.gen(function* () {
        const seen = yield* Ref.make<ReadonlyArray<Message>>([])

        const slowAgent: Behaviour = {
          receive: (context, message) =>
            Effect.andThen(Effect.sleep(slowness), recording(seen).receive(context, message))
        }

        const figures = yield* Effect.gen(function* () {
          yield* sendVia("storm-window", "storm-pm", "first")
          yield* sendVia("storm-window", "storm-pm", "second")
          yield* until(Ref.get(seen), (messages) => messages.length >= 2)
          const recorder = yield* Effect.service(Performance.Performance)

          return yield* recorder.figures
        }).pipe(
          Effect.provide(
            storm(preset, MailboxRepo.memory, ":memory:", everyKind(seen, { Agent: slowAgent })).pipe(
              Layer.provideMerge(Performance.layer)
            )
          )
        )

        const hop = figures.find((figure) => figure.kind === "hop" && figure.name === "storm-window to storm-pm")

        assert.strictEqual(hop?.count, 2)
        assert.isTrue((hop?.max ?? 0) >= Duration.toMillis(slowness))
      })
  )
})
