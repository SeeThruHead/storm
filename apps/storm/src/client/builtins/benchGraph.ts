import { Definition } from "@storm/graph/Definition.ts"
import { Schema } from "effect"

const slices = 50

const perSlice = 100

const agents = slices * perSlice

const sliceName = (slice: number): string => `slice-${slice}`

const agentName = (index: number): string => `agent-${index}`

const groups = Array.from({ length: slices }, (_, slice) => [
  sliceName(slice),
  { _tag: "Group", display: `Slice ${slice}`, level: "slice", boundary: "home" }
])

const members = Array.from({ length: agents }, (_, index) => [
  agentName(index),
  { _tag: "Agent", in: sliceName(Math.floor(index / perSlice)), role: "worker" }
])

const ring = Array.from({ length: agents }, (_, index) => ({
  kind: "talks",
  from: agentName(index),
  to: agentName((index + 1) % agents)
}))

const across = Array.from({ length: 2000 }, (_, index) => ({
  kind: "talks",
  from: agentName(index),
  to: agentName((index + perSlice / 2 + perSlice) % agents)
}))

export const benchGraph = (): Definition =>
  Schema.decodeUnknownSync(Definition)({
    nodes: Object.fromEntries([...groups, ...members]),
    edges: [...ring, ...across]
  })

export const benchSize = (search: string): number | null => (new URLSearchParams(search).has("bench") ? agents : null)

const benched: Definition | null =
  typeof location === "undefined" || benchSize(location.search) === null ? null : benchGraph()

export const shownGraph = (graph: Definition): Definition => benched ?? graph

const query = typeof location === "undefined" ? new URLSearchParams() : new URLSearchParams(location.search)

export const forcedRenderer = query.get("renderer") === "canvas2d" ? "canvas2d" : "webgl2"

export const benchMoving = Number(query.get("moving") ?? 0)
