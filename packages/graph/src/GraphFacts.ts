import { Actor } from "@storm/kernel/Actor.ts"
import { FactKind } from "@storm/primitives/Fact.ts"
import type { StoredFact } from "@storm/primitives/Fact.ts"
import { Option, Schema } from "effect"
import { Mapping } from "./Definition.ts"
import { Edit } from "./Edit.ts"

export const editKind = FactKind.make("graph.edited")
export const editMadeKind = FactKind.make("graph.edit-made")
export const mappingSetKind = FactKind.make("graph.mapping-set")

export const EditMade = Schema.Struct({ edit: Edit, by: Actor })

export type EditMade = typeof EditMade.Type

export const MappingSet = Schema.Struct({ mapping: Mapping, by: Actor })

export type MappingSet = typeof MappingSet.Type

const decodeEdit = Schema.decodeUnknownOption(Schema.toCodecJson(Edit))
const decodeEditMade = Schema.decodeUnknownOption(Schema.toCodecJson(EditMade))
const decodeMappingSet = Schema.decodeUnknownOption(Schema.toCodecJson(MappingSet))

export const encodeEditMade = Schema.encodeEffect(Schema.toCodecJson(EditMade))
export const encodeMappingSet = Schema.encodeEffect(Schema.toCodecJson(MappingSet))

export const editOf = (fact: StoredFact): Option.Option<Edit> => {
  if (fact.kind === editKind) return decodeEdit(fact.data)

  if (fact.kind === editMadeKind) return Option.map(decodeEditMade(fact.data), (made) => made.edit)

  return Option.none()
}

export const mappingOf = (fact: StoredFact): Option.Option<Mapping> =>
  fact.kind === mappingSetKind ? Option.map(decodeMappingSet(fact.data), (set) => set.mapping) : Option.none()
