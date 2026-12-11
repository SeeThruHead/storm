import { Schema } from "effect"
import { DocSlug, MessageId, NodeName, TerminalId, TicketKey } from "./Ids.ts"

export const TicketRef = Schema.TaggedStruct("TicketRef", { key: TicketKey })

export const DocRef = Schema.TaggedStruct("DocRef", { doc: DocSlug })

export const RoomRef = Schema.TaggedStruct("RoomRef", { slice: NodeName })

export const MessageRef = Schema.TaggedStruct("MessageRef", { id: MessageId, from: NodeName, to: NodeName })

export const TerminalRef = Schema.TaggedStruct("TerminalRef", { terminal: TerminalId })

export const Ref = Schema.Union([TicketRef, DocRef, RoomRef, MessageRef, TerminalRef]).pipe(
  Schema.toTaggedUnion("_tag")
)

export type Ref = typeof Ref.Type
