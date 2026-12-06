import { SqliteClient } from "@effect/sql-sqlite-bun"
import { BunFileSystem } from "@effect/platform-bun"
import { assert, describe, it } from "@effect/vitest"
import { NodeName } from "@storm/kernel/Ids.ts"
import { start } from "@storm/primitives/Fact.ts"
import { FactLog } from "@storm/primitives/FactLog.ts"
import { FactLogRepo } from "@storm/primitives/FactLogRepo.ts"
import { Deferred, Duration, Effect, Exit, FileSystem, Layer, Ref, Schedule, Schema, Stream, Fiber } from "effect"
import { SingleRunner, TestRunner } from "effect/cluster"
import type { MessageStorage, Runners, Sharding } from "effect/cluster"
import { Digest, SecureRandom } from "effect/crypto"
import { Definition, EdgeKind, Node, Processes } from "./Definition.ts"
import type { Edge, Mapping, NodeKind } from "./Definition.ts"
import { Graph } from "./Graph.ts"
import { Network, isFlow } from "./Network.ts"
import { NodeKinds, room } from "./NodeKind.ts"
import type { Behaviour, Message } from "./NodeKind.ts"
import { hops } from "./Route.ts"
import * as Runtime from "./Runtime.ts"

const node = (name: string) => NodeName.make(name)

const processes = Schema.decodeSync(Processes)({
  fallback: "pm-preset",
  known: { "pm-preset": { name: "pm-preset", display: "PM", roles: ["PM"], chat: "PM", board: [], who: "Who" } }
})

const mapping: Mapping = { name: "none", rules: [] }

const preset = Schema.decodeSync(Definition)({
  nodes: {
    shane: { _tag: "Human", display: "Shane" },
    storm: { _tag: "Group", display: "Storm", level: "slice", boundary: "home" }
  },
  edges: []
})

const ring = Schema.decodeSync(Definition)({
  nodes: {
    x: { _tag: "Agent", role: "worker" },
    y: { _tag: "Agent", role: "worker" },
    r1: { _tag: "Channel", display: "one" },
    r2: { _tag: "Channel", display: "two" },
    r3: { _tag: "Channel", display: "three" }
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
  receive: (_, message) => Ref.update(seen, (messages) => [...messages, message])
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

const factsIn = (filename: string) => FactLog.layer([]).pipe(Layer.provide(FactLogRepo.sqlite(filename)))

const singleRunner = (filename: string) =>
  SingleRunner.layer({
    runnerStorage: "memory",
    shardingConfig: {
      entityMessagePollInterval: Duration.millis(50),
      entityTerminationTimeout: Duration.millis(100)
    }
  }).pipe(Layer.provide(SqliteClient.layer({ filename })), Layer.provide(Digest.layerWebCrypto))

const storm = <E>(
  graph: Definition,
  cluster: Layer.Layer<Sharding.Sharding | Runners.Runners | MessageStorage.MessageStorage, E>,
  facts: string,
  behaviours: Layer.Layer<NodeKinds>
) =>
  Runtime.layer({ graph, owner: node("shane"), mapping, processes }).pipe(
    Layer.provide(behaviours),
    Layer.provideMerge(cluster),
    Layer.provideMerge(factsIn(facts)),
    Layer.provide(SecureRandom.layerWebCrypto)
  )

const until = <A>(read: Effect.Effect<A>, done: (value: A) => boolean) =>
  read.pipe(
    Effect.repeat({ until: done, schedule: Schedule.spaced(Duration.millis(10)) }),
    Effect.timeout(Duration.seconds(5))
  )

const sentCount = Effect.gen(function* () {
  const log = yield* FactLog
  const facts = yield* log.after(start, Number.MAX_SAFE_INTEGER).pipe(Effect.orDie)

  return facts.filter(isFlow).filter((fact) => Schema.is(Schema.TaggedStruct("MessageSent", {}))(fact.data)).length
})

describe("Graph runtime", () => {
  it.live("a message sent along an edge reaches the receiver with its sender and edge, and the flow records it", () =>
    Effect.gen(function* () {
      const seen = yield* Ref.make<ReadonlyArray<Message>>([])
      yield* Effect.gen(function* () {
        const network = yield* Network
        const graph = yield* Graph
        const flowing = yield* graph.flow.pipe(
          Stream.filter((flow) => flow._tag === "MessageSent"),
          Stream.take(1),
          Stream.runCollect,
          Effect.forkChild
        )
        yield* Effect.yieldNow
        const sent = yield* network.send(node("storm-window"), node("storm-pm"), "plan the week")
        const received = yield* until(Ref.get(seen), (messages) => messages.length > 0)
        const flowed = yield* Fiber.join(flowing)

        assert.deepStrictEqual(received, [sent])
        assert.strictEqual(sent.along, "talks")
        assert.deepStrictEqual(
          Array.from(flowed).map((flow) => flow._tag === "MessageSent" && flow.to),
          [node("storm-pm")]
        )
      }).pipe(Effect.provide(storm(preset, TestRunner.layer, ":memory:", everyKind(seen))))
    })
  )

  it.live("refuses a send where no edge leads, and delivers nothing", () =>
    Effect.gen(function* () {
      const seen = yield* Ref.make<ReadonlyArray<Message>>([])
      yield* Effect.gen(function* () {
        const network = yield* Network
        const refused = yield* Effect.exit(network.send(node("storm-window"), node("storm-lead"), "skip the PM"))

        assert.isTrue(Exit.hasFails(refused))
        const sent = yield* sentCount

        assert.strictEqual(sent, 0)
      }).pipe(Effect.provide(storm(preset, TestRunner.layer, ":memory:", everyKind(seen))))
    })
  )

  it.live("a room passes a post to every member except the one who posted", () =>
    Effect.gen(function* () {
      const seen = yield* Ref.make<ReadonlyArray<Message>>([])
      yield* Effect.gen(function* () {
        const network = yield* Network
        yield* network.send(node("storm-pm"), node("storm-room"), "standup in five")
        const received = yield* until(Ref.get(seen), (messages) => messages.length >= 3)

        assert.sameMembers(
          received.filter((message) => message.from === node("storm-room")).map((message) => message.to),
          [node("storm-lead"), node("storm-workers")]
        )
      }).pipe(Effect.provide(storm(preset, TestRunner.layer, ":memory:", everyKind(seen))))
    })
  )

  it.live("a room never passes a post on to another room, so a post cannot circle a ring of rooms", () =>
    Effect.gen(function* () {
      const seen = yield* Ref.make<ReadonlyArray<Message>>([])
      yield* Effect.gen(function* () {
        const network = yield* Network
        yield* network.send(node("x"), node("r1"), "hello rooms")
        yield* until(Ref.get(seen), (messages) => messages.length >= 2)
        yield* Effect.sleep(Duration.millis(200))
        const received = yield* Ref.get(seen)

        assert.sameMembers(
          received.map((message) => message.to),
          [node("r1"), node("y")]
        )
      }).pipe(Effect.provide(storm(ring, TestRunner.layer, ":memory:", everyKind(seen))))
    })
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
        const network = yield* Network
        const graph = yield* Graph
        yield* graph.apply({ _tag: "Connect", edge })
        const message = yield* network.send(node("storm-window"), node("storm-lead"), "are you there")
        yield* Deferred.await(holding)

        return message
      }).pipe(
        Effect.provide(
          storm(
            preset,
            singleRunner(cluster),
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
      }).pipe(Effect.provide(storm(preset, singleRunner(cluster), facts, everyKind(secondSeen))))

      assert.deepStrictEqual(after.received, [sent])
      assert.deepInclude(after.definition.edges, edge)
    }).pipe(Effect.scoped, Effect.provide(BunFileSystem.layer))
  )
})

const Name = Schema.Literals(["a", "b", "c", "d", "e"])
const Kind = Schema.Literals(["Agent", "Channel", "Queue", "Human"])
const GenEdge = Schema.Struct({ kind: EdgeKind, from: Name, to: Name })
const Op = Schema.Union([
  Schema.TaggedStruct("Send", { from: Name, to: Name }),
  Schema.TaggedStruct("Connect", { edge: GenEdge }),
  Schema.TaggedStruct("Cut", { edge: GenEdge }),
  Schema.TaggedStruct("RemoveNode", { name: Name })
])

const nodeOf = (kind: typeof Kind.Type): Node => {
  switch (kind) {
    case "Agent":
      return Schema.decodeSync(Node)({ _tag: "Agent", role: "worker" })
    case "Channel":
      return { _tag: "Channel", display: "room" }
    case "Queue":
      return { _tag: "Queue", display: "queue" }
    case "Human":
      return { _tag: "Human", display: "someone" }
  }
}

const sameEdge = (left: Edge, right: Edge): boolean =>
  left.kind === right.kind && left.from === right.from && left.to === right.to

const toEdge = (edge: typeof GenEdge.Type): Edge => ({ kind: edge.kind, from: node(edge.from), to: node(edge.to) })

const generated = (
  nodes: ReadonlyArray<{ readonly name: typeof Name.Type; readonly kind: typeof Kind.Type }>,
  edges: ReadonlyArray<typeof GenEdge.Type>
): Definition => {
  const named = Object.fromEntries(nodes.map(({ name, kind }) => [name, nodeOf(kind)]))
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

describe("Graph runtime law", () => {
  it.live.prop(
    "no message reaches a node without an edge from its sender, through room fan-out and edits mid-run",
    {
      nodes: Schema.Array(Schema.Struct({ name: Name, kind: Kind })),
      edges: Schema.Array(GenEdge),
      ops: Schema.Array(Op)
    },
    Effect.fnUntraced(function* ({ nodes, edges, ops }) {
      const seen = yield* Ref.make<ReadonlyArray<Message>>([])
      const graph = generated(nodes, edges)

      yield* Effect.gen(function* () {
        const network = yield* Network
        const live = yield* Graph
        const first = yield* live.definition
        const definitions = yield* Ref.make<ReadonlyArray<Definition>>([first])

        yield* Effect.forEach(ops, (op) =>
          op._tag === "Send"
            ? Effect.ignore(network.send(node(op.from), node(op.to), "hello"))
            : live
                .apply(
                  op._tag === "RemoveNode"
                    ? { _tag: "RemoveNode", name: node(op.name) }
                    : { _tag: op._tag, edge: toEdge(op.edge) }
                )
                .pipe(
                  Effect.flatMap((definition) => Ref.update(definitions, (all) => [...all, definition])),
                  Effect.ignore
                )
        )

        const sent = yield* sentCount
        const received = yield* until(Ref.get(seen), (messages) => messages.length >= sent)
        const history = yield* Ref.get(definitions)

        received.forEach((message) => assert.isTrue(history.some(allowedIn(message))))
      }).pipe(Effect.provide(storm(graph, TestRunner.layer, ":memory:", everyKind(seen))))
    }),
    { timeout: 60_000, arbitrary: { runs: 30 } }
  )
})
