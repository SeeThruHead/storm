import { BunFileSystem } from "@effect/platform-bun"
import { assert, describe, it } from "@effect/vitest"
import type { Edge } from "@storm/graph/Definition.ts"
import { Definition } from "@storm/graph/Definition.ts"
import { team } from "@storm/graph/Preset.ts"
import { NodeName } from "@storm/kernel/Ids.ts"
import { Graph } from "@storm/graph/Graph.ts"
import { Sessions } from "@storm/sessions/Sessions.ts"
import { Effect, FileSystem, Option, Schema } from "effect"
import * as Real from "./Real.ts"

const storm = NodeName.make("storm")

const shane = NodeName.make("shane")

const workers = ["storm-worker-1", "storm-worker-2", "storm-worker-3"]

const shipped = Effect.fnUntraced(function* (file: string) {
  const fs = yield* FileSystem.FileSystem
  const text = yield* fs.readFileString(new URL(`../../${file}`, import.meta.url).pathname)

  return yield* Schema.decodeEffect(Schema.fromJsonString(Definition))(text)
})

const pooled = (name: string): ReadonlyArray<string> => (name === "storm-workers" ? workers : [name])

const asText = (edge: Edge): string => `${edge.kind} ${edge.from} -> ${edge.to}`

const presetEdges = team(storm, shane).edges.flatMap((edge) =>
  pooled(edge.from).flatMap((from) => pooled(edge.to).map((to) => `${edge.kind} ${from} -> ${to}`))
)

describe("the Storm team graph for the move-in", () => {
  it.effect("is wired exactly like Shane's preset, with the worker pool as three named workers", () =>
    Effect.gen(function* () {
      const graph = yield* shipped("graph.team.json")

      assert.sameMembers(graph.edges.map(asText), presetEdges)
      assert.strictEqual(graph.edges.length, presetEdges.length)
    }).pipe(Effect.provide(BunFileSystem.layer))
  )

  it.effect("gives every agent a brief and a worktree of its own", () =>
    Effect.gen(function* () {
      const graph = yield* shipped("graph.team.json")
      const agents = Object.entries(graph.nodes).flatMap(([name, node]) =>
        node._tag === "Agent" ? [{ name, node }] : []
      )
      const workdirs = agents.map(({ node }) => node.workdir ?? "")

      assert.sameMembers(
        agents.map(({ name }) => name),
        ["storm-pm", "storm-lead", ...workers]
      )
      assert.isTrue(agents.every(({ name, node }) => (node.brief ?? "").startsWith(`You are ${name},`)))
      assert.deepStrictEqual(
        workdirs,
        agents.map(({ name }) => `/home/sth/.herdr/worktrees/storm/sk-agent-${name}`)
      )
    }).pipe(Effect.provide(BunFileSystem.layer))
  )

  it.effect("keeps the PM the only one wired to Shane's window, and leaves the deployed graph as it is", () =>
    Effect.gen(function* () {
      const graph = yield* shipped("graph.team.json")
      const today = yield* shipped("graph.json")

      assert.deepStrictEqual(
        graph.edges.filter((edge) => edge.from === "storm-window" || edge.to === "storm-window").map(asText),
        ["talks storm-window -> storm-pm"]
      )
      assert.deepStrictEqual(Object.keys(today.nodes).toSorted(), ["shane", "storm", "storm-pm", "storm-window"])
    }).pipe(Effect.provide(BunFileSystem.layer))
  )
})

describe("the real composition on the team graph", () => {
  it.live(
    "boots with all five agents present and quiet, before any Claude auth is set",
    () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem
        const directory = yield* fs.makeTempDirectoryScoped()
        const agents = yield* Effect.flatMap(Effect.service(Sessions), (sessions) => sessions.agents).pipe(
          Effect.provide(
            Real.layer({
              data: `${directory}/data`,
              graph: new URL("../../graph.team.json", import.meta.url).pathname,
              home: directory,
              shell: "/bin/bash",
              path: "/usr/bin:/bin",
              machine: "sthdev",
              terminals: "in-process",
              agents: Option.none()
            })
          )
        )

        assert.sameMembers(
          agents.map((status) => status.agent),
          ["storm-pm", "storm-lead", ...workers]
        )
        assert.isTrue(agents.every((status) => status.state === "asleep"))
      }).pipe(Effect.scoped, Effect.provide(BunFileSystem.layer)),
    { timeout: 30_000 }
  )
})

const settingsOn = (directory: string, graph: string): Real.Settings => ({
  data: `${directory}/data`,
  graph,
  home: directory,
  shell: "/bin/bash",
  path: "/usr/bin:/bin",
  machine: "sthdev",
  terminals: "in-process",
  agents: Option.none()
})

const graphNow = (settings: Real.Settings) =>
  Effect.flatMap(Effect.service(Graph), (graph) => graph.definition).pipe(Effect.provide(Real.layer(settings)))

const today = new URL("../../graph.json", import.meta.url).pathname

const theTeam = new URL("../../graph.team.json", import.meta.url).pathname

const pmEdge: Edge = { kind: "talks", from: NodeName.make("storm-window"), to: NodeName.make("storm-pm") }

describe("switching between today's graph and the team graph", () => {
  it.live(
    "replays only the edits made on the graph the server started from, so each graph comes back as it was left",
    () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem
        const directory = yield* fs.makeTempDirectoryScoped()
        const teamGraph = yield* shipped("graph.team.json")

        yield* Effect.flatMap(Effect.service(Graph), (graph) => graph.apply({ _tag: "Cut", edge: pmEdge })).pipe(
          Effect.provide(Real.layer(settingsOn(directory, today)))
        )
        const onTheTeam = yield* graphNow(settingsOn(directory, theTeam))
        yield* Effect.flatMap(Effect.service(Graph), (graph) =>
          graph.apply({ _tag: "RemoveNode", name: NodeName.make("storm-worker-3") })
        ).pipe(Effect.provide(Real.layer(settingsOn(directory, theTeam))))
        const backToToday = yield* graphNow(settingsOn(directory, today))
        const teamAgain = yield* graphNow(settingsOn(directory, theTeam))

        assert.deepStrictEqual(onTheTeam, teamGraph)
        assert.deepStrictEqual(backToToday.edges, [])
        assert.sameMembers(Object.keys(backToToday.nodes), ["shane", "storm", "storm-window", "storm-pm"])
        assert.notProperty(teamAgain.nodes, "storm-worker-3")
        assert.deepStrictEqual(
          teamAgain.edges.map(asText),
          teamGraph.edges.filter((edge) => edge.from !== "storm-worker-3" && edge.to !== "storm-worker-3").map(asText)
        )
      }).pipe(Effect.scoped, Effect.provide(BunFileSystem.layer)),
    { timeout: 30_000 }
  )
})
