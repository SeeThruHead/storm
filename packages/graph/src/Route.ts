import type { NodeName } from "@storm/kernel/Ids.ts"
import type { Definition } from "./Definition.ts"
import * as Structure from "./Structure.ts"

export type Hop = Structure.Hop

export const isTwoWay = Structure.isTwoWay

export const hops = (definition: Definition, from: NodeName): ReadonlyArray<Hop> =>
  Structure.hops(Structure.of(definition), from)

export const canReach = (definition: Definition, from: NodeName, to: NodeName): boolean =>
  hops(definition, from).some((hop) => hop.to === to)
