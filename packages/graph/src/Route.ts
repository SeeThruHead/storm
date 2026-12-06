import type { NodeName } from "@storm/kernel/Ids.ts"
import { Array as Arr, Option } from "effect"
import type { Definition, Edge, EdgeKind } from "./Definition.ts"

export type Hop = { readonly to: NodeName; readonly along: EdgeKind }

const isChannel = (definition: Definition, name: NodeName): boolean =>
  Option.exists(Option.fromNullishOr(definition.nodes[name]), (node) => node._tag === "Channel")

const leaving = (definition: Definition, from: NodeName): ReadonlyArray<Hop> =>
  definition.edges.filter((edge) => edge.from === from).map((edge) => ({ to: edge.to, along: edge.kind }))

const isMembership =
  (channel: NodeName) =>
  (edge: Edge): boolean =>
    edge.kind === "talks" && edge.to === channel

const members = (definition: Definition, channel: NodeName): ReadonlyArray<Hop> =>
  definition.edges.filter(isMembership(channel)).map((edge) => ({ to: edge.from, along: edge.kind }))

const sameHop = (left: Hop, right: Hop): boolean => left.to === right.to && left.along === right.along

export const hops = (definition: Definition, from: NodeName): ReadonlyArray<Hop> =>
  isChannel(definition, from)
    ? Arr.dedupeWith([...leaving(definition, from), ...members(definition, from)], sameHop)
    : leaving(definition, from)

export const canReach = (definition: Definition, from: NodeName, to: NodeName): boolean =>
  hops(definition, from).some((hop) => hop.to === to)
