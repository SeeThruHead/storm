import { Actor } from "@storm/kernel/Actor.ts"
import { DocId, DocSlug, DocSpaceId, NodeName, TicketKey } from "@storm/kernel/Ids.ts"
import { Schema } from "effect"

export const DocSpace = Schema.Struct({
  id: DocSpaceId,
  slice: NodeName,
  target: Schema.Literals(["storm", "obsidian", "notion", "confluence"]),
  sync: Schema.Struct({ state: Schema.Literals(["ok", "pending", "local"]), note: Schema.String })
})

export type DocSpace = typeof DocSpace.Type

export const ChecklistItem = Schema.Union([
  Schema.TaggedStruct("TicketItem", { key: TicketKey }),
  Schema.TaggedStruct("TextItem", { text: Schema.NonEmptyString, done: Schema.Boolean })
]).pipe(Schema.toTaggedUnion("_tag"))

export const Block = Schema.Union([
  Schema.TaggedStruct("Heading", { text: Schema.NonEmptyString }),
  Schema.TaggedStruct("Paragraph", { text: Schema.String }),
  Schema.TaggedStruct("Checklist", { items: Schema.Array(ChecklistItem) }),
  Schema.TaggedStruct("Tickets", { keys: Schema.Array(TicketKey) })
]).pipe(Schema.toTaggedUnion("_tag"))

export type Block = typeof Block.Type

export const DocSummary = Schema.Struct({
  id: DocId,
  slug: DocSlug,
  space: DocSpaceId,
  kind: Schema.Literals(["prd", "doc"]),
  title: Schema.NonEmptyString,
  owner: Actor,
  updatedAt: Schema.DateTimeUtc,
  state: Schema.optionalKey(Schema.Literals(["draft", "approved"])),
  target: Schema.optionalKey(Schema.NonEmptyString)
})

export type DocSummary = typeof DocSummary.Type

export const Doc = Schema.Struct({ summary: DocSummary, blocks: Schema.Array(Block) })

export type Doc = typeof Doc.Type

export class DocSpaceNotFound extends Schema.TaggedError<DocSpaceNotFound, { readonly brand: unique symbol }>()(
  "DocSpaceNotFound",
  { space: DocSpaceId, message: Schema.String }
) {}

export class DocNotFound extends Schema.TaggedError<DocNotFound, { readonly brand: unique symbol }>()("DocNotFound", {
  doc: DocSlug,
  message: Schema.String
}) {}

export const linkedTickets = (blocks: ReadonlyArray<Block>): ReadonlyArray<TicketKey> =>
  blocks.flatMap(
    Block.match({
      Checklist: (checklist) => checklist.items.filter(ChecklistItem.isAnyOf(["TicketItem"])).map((item) => item.key),
      Tickets: (tickets) => tickets.keys,
      Heading: () => [],
      Paragraph: () => []
    })
  )
