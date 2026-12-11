import { NodeName } from "@storm/kernel/Ids.ts"
import { Effect, Graph, Option, Schema } from "effect"
import type { Definition, Edge, EdgeKind, Node } from "./Definition.ts"

export type Placed = { readonly name: NodeName; readonly node: Node }

export type Hop = { readonly to: NodeName; readonly along: EdgeKind }

export type Structure = {
  readonly at: ReadonlyMap<NodeName, Graph.NodeIndex>
  readonly wiring: Graph.DirectedGraph<Placed, Edge>
  readonly containment: Graph.DirectedGraph<Placed, "in">
}

export const Link = Schema.Literals(["talks", "spawns", "takes", "opens", "wakes", "reports", "in", "owner"])
export type Link = typeof Link.Type

export const MissingEnd = Schema.TaggedStruct("MissingEnd", {
  from: NodeName,
  to: NodeName,
  along: Link,
  missing: NodeName
})
export const ContainmentCycle = Schema.TaggedStruct("ContainmentCycle", { path: Schema.Array(NodeName) })
export const Unreachable = Schema.TaggedStruct("Unreachable", { node: NodeName })

export const Problem = Schema.Union([MissingEnd, ContainmentCycle, Unreachable])
export type Problem = typeof Problem.Type

type Joined = { readonly from: NodeName; readonly to: NodeName; readonly along: Link }

export const isTwoWay = (kind: EdgeKind): boolean => kind === "talks"

const placedOf = (definition: Definition): ReadonlyArray<Placed> =>
  Object.entries(definition.nodes).map(([name, node]) => ({ name: NodeName.make(name), node }))

const containerOf = (node: Node): Option.Option<NodeName> =>
  node._tag === "Human" ? Option.none() : Option.fromNullishOr(node.in)

const ownerOf = (node: Node): Option.Option<NodeName> =>
  node._tag === "Window" || node._tag === "Terminal" ? Option.some(node.owner) : Option.none()

const containments = (placed: ReadonlyArray<Placed>): ReadonlyArray<Joined> =>
  placed.flatMap(({ name, node }) =>
    Option.toArray(Option.map(containerOf(node), (container): Joined => ({ from: name, to: container, along: "in" })))
  )

const ownerships = (placed: ReadonlyArray<Placed>): ReadonlyArray<Joined> =>
  placed.flatMap(({ name, node }) =>
    Option.toArray(Option.map(ownerOf(node), (owner): Joined => ({ from: name, to: owner, along: "owner" })))
  )

const wires = (definition: Definition): ReadonlyArray<Joined> =>
  definition.edges.map((edge) => ({ from: edge.from, to: edge.to, along: edge.kind }))

const ends = (at: ReadonlyMap<NodeName, Graph.NodeIndex>, joined: Joined) =>
  Option.all({ source: Option.fromNullishOr(at.get(joined.from)), target: Option.fromNullishOr(at.get(joined.to)) })

const graphOf = <E>(
  placed: ReadonlyArray<Placed>,
  at: ReadonlyMap<NodeName, Graph.NodeIndex>,
  links: ReadonlyArray<{ readonly joined: Joined; readonly data: E }>
): Graph.DirectedGraph<Placed, E> =>
  Graph.fromSnapshot({
    type: "directed",
    nodes: placed.map((data, index) => ({ index, data })),
    edges: links.flatMap(({ joined, data }, index) =>
      Option.toArray(Option.map(ends(at, joined), (both) => ({ index, ...both, data })))
    )
  })

export const of = (definition: Definition): Structure => {
  const placed = placedOf(definition)
  const at = new Map(placed.map(({ name }, index) => [name, index] as const))

  return {
    at,
    wiring: graphOf(
      placed,
      at,
      definition.edges.map((edge) => ({ joined: { from: edge.from, to: edge.to, along: edge.kind }, data: edge }))
    ),
    containment: graphOf(
      placed,
      at,
      containments(placed).map((joined) => ({ joined, data: "in" as const }))
    )
  }
}

const nameAt = <E>(graph: Graph.DirectedGraph<Placed, E>, index: Graph.NodeIndex): ReadonlyArray<NodeName> =>
  Option.toArray(Option.map(Graph.getNode(graph, index), (placed) => placed.name))

const indexOf = (structure: Structure, name: NodeName): ReadonlyArray<Graph.NodeIndex> =>
  Option.toArray(Option.fromNullishOr(structure.at.get(name)))

const edgesAt = (structure: Structure, indices: ReadonlyArray<Graph.EdgeIndex>): ReadonlyArray<Graph.Edge<Edge>> =>
  indices.flatMap((index) => Option.toArray(Graph.getEdge(structure.wiring, index)))

const leaving = (structure: Structure, from: Graph.NodeIndex): ReadonlyArray<Hop> =>
  edgesAt(structure, Graph.outgoingEdges(structure.wiring, from)).map(({ data }) => ({ to: data.to, along: data.kind }))

const answering = (structure: Structure, from: Graph.NodeIndex): ReadonlyArray<Hop> =>
  edgesAt(structure, Graph.incomingEdges(structure.wiring, from))
    .filter(({ data }) => isTwoWay(data.kind))
    .map(({ data }) => ({ to: data.from, along: data.kind }))

const sameHop = (left: Hop, right: Hop): boolean => left.to === right.to && left.along === right.along

const firstOfEach = (hop: Hop, index: number, all: ReadonlyArray<Hop>): boolean =>
  all.findIndex((other) => sameHop(other, hop)) === index

export const hops = (structure: Structure, from: NodeName): ReadonlyArray<Hop> =>
  indexOf(structure, from)
    .flatMap((index) => [...leaving(structure, index), ...answering(structure, index)])
    .filter(firstOfEach)

export const containers = (structure: Structure, name: NodeName): ReadonlyArray<NodeName> =>
  indexOf(structure, name).flatMap((index) =>
    Array.from(Graph.values(Graph.dfs(structure.containment, { start: [index] })))
      .slice(1)
      .map((placed) => placed.name)
  )

export const members = (structure: Structure, container: NodeName): ReadonlyArray<NodeName> =>
  indexOf(structure, container).flatMap((index) =>
    Graph.neighborsDirected(structure.containment, index, "incoming").flatMap((member) =>
      nameAt(structure.containment, member)
    )
  )

const missing = (definition: Definition, at: ReadonlyMap<NodeName, Graph.NodeIndex>): ReadonlyArray<Problem> => {
  const placed = placedOf(definition)

  return [...wires(definition), ...containments(placed), ...ownerships(placed)]
    .filter((joined) => Option.isNone(ends(at, joined)))
    .map((joined) => MissingEnd.make({ ...joined, missing: at.has(joined.from) ? joined.to : joined.from }))
}

const cycles = (structure: Structure): ReadonlyArray<Problem> =>
  Option.toArray(
    Option.map(Graph.findCycle(structure.containment), (cycle) =>
      ContainmentCycle.make({ path: cycle.path.flatMap((index) => nameAt(structure.containment, index)) })
    )
  )

const isEntry = (definition: Definition, placed: Placed): boolean => {
  if (placed.node._tag === "Schedule") return true
  if (placed.node._tag !== "Window") return false
  return definition.nodes[placed.node.owner]?._tag === "Human"
}

const ownsWindow = (definition: Definition, human: NodeName): boolean =>
  Object.values(definition.nodes).some((node) => node._tag === "Window" && node.owner === human)

const isExempt = (definition: Definition, placed: Placed): boolean =>
  placed.node._tag === "Group" || (placed.node._tag === "Human" && ownsWindow(definition, placed.name))

const entries = (definition: Definition, structure: Structure): Array<Graph.NodeIndex> =>
  placedOf(definition)
    .filter((placed) => isEntry(definition, placed))
    .flatMap((placed) => indexOf(structure, placed.name))

const reached = (definition: Definition, structure: Structure): ReadonlyArray<NodeName> => {
  const start = entries(definition, structure)
  if (start.length === 0) return []
  return Array.from(Graph.values(Graph.bfs(structure.wiring, { start, direction: "undirected" }))).map(
    (placed) => placed.name
  )
}

const unreachable = (definition: Definition, structure: Structure): ReadonlyArray<Problem> => {
  const seen = reached(definition, structure)

  return placedOf(definition)
    .filter((placed) => !isExempt(definition, placed) && !seen.includes(placed.name))
    .map((placed) => Unreachable.make({ node: placed.name }))
}

export const problems = (definition: Definition): ReadonlyArray<Problem> => {
  const structure = of(definition)

  return [...missing(definition, structure.at), ...cycles(structure), ...unreachable(definition, structure)]
}

export class GraphUnsound extends Schema.TaggedError<GraphUnsound, { readonly brand: unique symbol }>()(
  "GraphUnsound",
  { problems: Schema.Array(Problem), message: Schema.String }
) {}

export const isRefusing = (problem: Problem): boolean => problem._tag !== "Unreachable"

export const refusals = (definition: Definition): ReadonlyArray<Problem> => problems(definition).filter(isRefusing)

const linkWords: Readonly<Record<Link, string>> = {
  talks: "talk to",
  spawns: "spawn",
  takes: "take from",
  opens: "open",
  wakes: "wake",
  reports: "report to",
  in: "sit in",
  owner: "be owned by"
}

export const said = (problem: Problem): string => {
  switch (problem._tag) {
    case "MissingEnd":
      return `${problem.from} is set to ${linkWords[problem.along]} ${problem.to}, but there is no node ${problem.missing}.`
    case "ContainmentCycle":
      return `These nodes sit inside each other in a circle: ${problem.path.join(" in ")}.`
    case "Unreachable":
      return `Nothing a person or a schedule starts can reach ${problem.node}.`
  }
}

export const checked = Effect.fn("Structure.checked")(function* (definition: Definition) {
  const found = problems(definition)
  yield* Effect.forEach(
    found.filter((problem) => !isRefusing(problem)),
    (problem) => Effect.logWarning(said(problem)),
    { discard: true }
  )
  const refused = found.filter(isRefusing)
  if (refused.length > 0) return yield* new GraphUnsound({ problems: refused, message: refused.map(said).join(" ") })

  return definition
})

const shapes: Readonly<Record<Node["_tag"], Graph.MermaidNodeShape>> = {
  Human: "circle",
  Group: "rectangle",
  Agent: "rounded",
  Pool: "subroutine",
  Queue: "cylindrical",
  Machine: "hexagon",
  Schedule: "stadium",
  Terminal: "rectangle",
  Window: "rectangle",
  Channel: "diamond"
}

export const mermaid = (definition: Definition): string =>
  Graph.toMermaid(of(definition).wiring, {
    direction: "LR",
    nodeLabel: (placed) => placed.name,
    edgeLabel: (edge) => edge.kind,
    nodeShape: (placed) => shapes[placed.node._tag]
  })
