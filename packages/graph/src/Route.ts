import type { NodeName } from "@storm/kernel/Ids.ts"
import { Array as Arr } from "effect"
import type { Definition, EdgeKind } from "./Definition.ts"

export type Hop = { readonly to: NodeName; readonly along: EdgeKind }

export const isTwoWay = (kind: EdgeKind): boolean => kind === "talks"

const leaving = (definition: Definition, from: NodeName): ReadonlyArray<Hop> =>
  definition.edges.filter((edge) => edge.from === from).map((edge) => ({ to: edge.to, along: edge.kind }))

const answering = (definition: Definition, from: NodeName): ReadonlyArray<Hop> =>
  definition.edges
    .filter((edge) => edge.to === from && isTwoWay(edge.kind))
    .map((edge) => ({ to: edge.from, along: edge.kind }))

const sameHop = (left: Hop, right: Hop): boolean => left.to === right.to && left.along === right.along

export const hops = (definition: Definition, from: NodeName): ReadonlyArray<Hop> =>
  Arr.dedupeWith([...leaving(definition, from), ...answering(definition, from)], sameHop)

export const canReach = (definition: Definition, from: NodeName, to: NodeName): boolean =>
  hops(definition, from).some((hop) => hop.to === to)
