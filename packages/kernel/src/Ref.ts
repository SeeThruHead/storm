import { Schema } from "effect"
import { DocSlug, NodeName, TicketKey } from "./Ids.ts"

export const TicketRef = Schema.TaggedStruct("TicketRef", { key: TicketKey })

export const DocRef = Schema.TaggedStruct("DocRef", { doc: DocSlug })

export const RoomRef = Schema.TaggedStruct("RoomRef", { slice: NodeName })

export const Ref = Schema.Union([TicketRef, DocRef, RoomRef])
export type Ref = typeof Ref.Type
