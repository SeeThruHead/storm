import { Node } from "@storm/graph/Definition.ts"
import type { Definition, Edge, Shown } from "@storm/graph/Definition.ts"
import { Entry, entriesIn } from "@storm/graph/Queue.ts"
import type { Liveness, Pass, Pulse } from "@storm/graph/Pulse.ts"
import { edgeKey } from "@storm/graph/Pulse.ts"
import { NodeName } from "@storm/kernel/Ids.ts"
import { Option } from "effect"

export const columnWidth = 300
export const lineHeight = 16
export const gap = 40
export const shownEntries = 3
export const headerHeight = 56
export const nodeWidth = 200
export const nodeHeight = 52

export type Point = { readonly x: number; readonly y: number }

export type Line = { readonly key: string; readonly text: string; readonly held: boolean; readonly y: number }

export type Placed = {
  readonly name: NodeName
  readonly kind: Node["_tag"]
  readonly at: Point
  readonly liveness: Liveness | "unknown"
  readonly lines: ReadonlyArray<Line>
  readonly summary: string
  readonly state: string
}

export type Drawn = {
  readonly key: string
  readonly source: NodeName
  readonly target: NodeName
  readonly from: Point
  readonly to: Point
  readonly kind: Edge["kind"]
  readonly shown: Shown
  readonly sent: number
  readonly forward: string
  readonly back: string
  readonly label: Point
}

export type Column = { readonly name: NodeName; readonly display: string; readonly x: number }

export type Drawing = {
  readonly width: number
  readonly height: number
  readonly columns: ReadonlyArray<Column>
  readonly nodes: ReadonlyArray<Placed>
  readonly edges: ReadonlyArray<Drawn>
}

export type Travel = { readonly key: number; readonly from: NodeName; readonly to: NodeName; readonly path: string }

const rank: Readonly<Record<Node["_tag"], number>> = {
  Human: 0,
  Window: 1,
  Agent: 2,
  Pool: 3,
  Queue: 4,
  Channel: 5,
  Machine: 6,
  Schedule: 7,
  Terminal: 8,
  Group: 9
}

const outside = NodeName.make("outside")

const names = (graph: Definition): ReadonlyArray<NodeName> =>
  Object.keys(graph.nodes).map((name) => NodeName.make(name))

const homeOf = (node: Node): NodeName => (Node.isAnyOf(["Human"])(node) ? outside : (node.in ?? outside))

const isDrawn = (node: Node): boolean => !Node.isAnyOf(["Group"])(node)

const rankOf = (graph: Definition, name: NodeName): number => rank[graph.nodes[name]?._tag ?? "Group"]

const byRank = (graph: Definition) => (left: NodeName, right: NodeName) => rankOf(graph, left) - rankOf(graph, right)

const sliceColumn = (graph: Definition, name: NodeName) =>
  Option.flatMap(Option.fromNullishOr(graph.nodes[name]), (node) =>
    Node.isAnyOf(["Group"])(node) && node.level === "slice"
      ? Option.some({ name, display: node.display })
      : Option.none()
  )

const columnsOf = (graph: Definition): ReadonlyArray<Column> =>
  [
    { name: outside, display: "People" },
    ...names(graph).flatMap((name) => Option.toArray(sliceColumn(graph, name)))
  ].map((column, index) => ({ ...column, x: gap + index * columnWidth + columnWidth / 2 }))

const membersOf = (graph: Definition, column: NodeName): ReadonlyArray<NodeName> =>
  names(graph)
    .filter((name) =>
      Option.exists(Option.fromNullishOr(graph.nodes[name]), (node) => isDrawn(node) && homeOf(node) === column)
    )
    .toSorted(byRank(graph))

const centre = (placed: ReadonlyArray<Placed>, name: NodeName): Option.Option<Point> =>
  Option.map(Option.fromNullishOr(placed.find((node) => node.name === name)), (node) => node.at)

export const entryText = (entry: Entry): string =>
  Entry.isAnyOf(["Held"])(entry) ? `${entry.item.text}, held by ${entry.by}` : `${entry.item.text}, waiting`

const linesOf = (entries: ReadonlyArray<Entry>, top: number): ReadonlyArray<Line> => [
  ...entries.slice(0, shownEntries).map((entry, index) => ({
    key: entry.item.id,
    text: entryText(entry),
    held: Entry.isAnyOf(["Held"])(entry),
    y: top + (index + 1) * lineHeight
  })),
  ...(entries.length > shownEntries
    ? [
        {
          key: "more",
          text: `and ${entries.length - shownEntries} more`,
          held: false,
          y: top + (shownEntries + 1) * lineHeight
        }
      ]
    : [])
]

type Stacked = { readonly placed: ReadonlyArray<Placed>; readonly bottom: number }

const stackOn =
  (graph: Definition, pulse: Pulse, column: Column) =>
  (stacked: Stacked, name: NodeName): Stacked => {
    const entries = entriesIn(pulse.queues, name)
    const lines = linesOf(entries, stacked.bottom + nodeHeight)

    const node: Placed = {
      name,
      kind: graph.nodes[name]?._tag ?? "Group",
      at: { x: column.x, y: stacked.bottom + nodeHeight / 2 },
      liveness: pulse.liveness[name] ?? "unknown",
      lines,
      summary: entries.map(entryText).join("; "),
      state: pulse.machines[name] ?? ""
    }

    return { placed: [...stacked.placed, node], bottom: stacked.bottom + nodeHeight + lines.length * lineHeight + gap }
  }

const stack = (graph: Definition, pulse: Pulse, column: Column): Stacked =>
  membersOf(graph, column.name).reduce(stackOn(graph, pulse, column), { placed: [], bottom: headerHeight })

const sentAlong = (pulse: Pulse, edge: Edge): number => {
  const forward = pulse.sent[edgeKey(edge.from, edge.to, edge.kind)] ?? 0

  if (edge.kind !== "talks") return forward

  return forward + (pulse.sent[edgeKey(edge.to, edge.from, edge.kind)] ?? 0)
}

type Curve = readonly [Point, Point, Point, Point]

const sameColumn = (from: Point, to: Point): boolean => Math.abs(to.x - from.x) < 1

const besideCurve = (from: Point, to: Point): Curve => {
  const outwards = to.y > from.y ? 1 : -1
  const side = (outwards * nodeWidth) / 2
  const bulge = outwards * Math.min(90, 30 + Math.abs(to.y - from.y) / 3)

  return [
    { x: from.x + side, y: from.y },
    { x: from.x + side + bulge, y: from.y },
    { x: to.x + side + bulge, y: to.y },
    { x: to.x + side, y: to.y }
  ]
}

const acrossCurve = (from: Point, to: Point): Curve => {
  const towards = Math.sign(to.x - from.x)
  const start = { x: from.x + (towards * nodeWidth) / 2, y: from.y }
  const end = { x: to.x - (towards * nodeWidth) / 2, y: to.y }
  const pull = Math.max(40, Math.abs(end.x - start.x) / 2)

  return [start, { x: start.x + towards * pull, y: start.y }, { x: end.x - towards * pull, y: end.y }, end]
}

const pathOf = ([start, first, second, end]: Curve): string =>
  `M ${start.x} ${start.y} C ${first.x} ${first.y}, ${second.x} ${second.y}, ${end.x} ${end.y}`

const halfway = ([start, first, second, end]: Curve): Point => ({
  x: (start.x + 3 * first.x + 3 * second.x + end.x) / 8,
  y: (start.y + 3 * first.y + 3 * second.y + end.y) / 8
})

const curveBetween = (from: Point, to: Point) => {
  const curve = sameColumn(from, to) ? besideCurve(from, to) : acrossCurve(from, to)
  const [start, first, second, end] = curve

  return { forward: pathOf(curve), back: pathOf([end, second, first, start]), label: halfway(curve) }
}

export const draw = (graph: Definition, pulse: Pulse): Drawing => {
  const columns = columnsOf(graph)
  const stacks = columns.map((column) => stack(graph, pulse, column))
  const nodes = stacks.flatMap((stacked) => stacked.placed)

  const edges = graph.edges.flatMap((edge) =>
    Option.toArray(
      Option.zipWith(centre(nodes, edge.from), centre(nodes, edge.to), (from, to) => ({
        key: edgeKey(edge.from, edge.to, edge.kind),
        source: edge.from,
        target: edge.to,
        from,
        to,
        kind: edge.kind,
        shown: edge.shown ?? "always",
        sent: sentAlong(pulse, edge),
        ...curveBetween(from, to)
      }))
    )
  )

  return {
    width: Math.max(1, columns.length) * columnWidth + 2 * gap,
    height: Math.max(headerHeight, ...stacks.map((stacked) => stacked.bottom)),
    columns,
    nodes,
    edges
  }
}

const joins = (edge: Drawn, pass: Pass): boolean => {
  if (edge.kind !== pass.along) return false

  if (edge.source === pass.from && edge.target === pass.to) return true

  return edge.kind === "talks" && edge.source === pass.to && edge.target === pass.from
}

const travelOf =
  (drawing: Drawing) =>
  (pass: Pass): ReadonlyArray<Travel> => {
    const edge = drawing.edges.find((drawn) => joins(drawn, pass))

    if (edge?.shown !== "always") return []

    const path = edge.source === pass.from ? edge.forward : edge.back

    return [{ key: pass.key, from: pass.from, to: pass.to, path }]
  }

export const travels = (drawing: Drawing, pulse: Pulse): ReadonlyArray<Travel> =>
  pulse.passes.flatMap(travelOf(drawing))
