import * as Action from "@storm/framework/Action.ts"
import { DocSlug, DocSpaceId } from "@storm/kernel/Ids.ts"
import { Schema } from "effect"
import { Block, Doc, DocNotFound, DocSpace, DocSpaceNotFound, DocSummary } from "./Doc.ts"

export const ListDocSpaces = Action.query("ListDocSpaces", {
  description: "Every doc space: its slice, the outside store it syncs with and that sync's state.",
  payload: Schema.Void,
  success: Schema.Array(DocSpace),
  error: Schema.Never
})

export const ListDocs = Action.query("ListDocs", {
  description: "The docs in a space: PRDs and documentation, with owner and when each last changed.",
  payload: Schema.Struct({ space: DocSpaceId }),
  success: Schema.Array(DocSummary),
  error: DocSpaceNotFound
})

export const GetDoc = Action.query("GetDoc", {
  description: "One doc with its blocks: headings, text, checklists and linked tickets.",
  payload: Schema.Struct({ doc: DocSlug }),
  success: Doc,
  error: DocNotFound
})

export const EditDoc = Action.command("EditDoc", {
  description: "Replace a doc's blocks with the edited ones.",
  payload: Schema.Struct({ doc: DocSlug, blocks: Schema.Array(Block) }),
  success: Doc,
  error: DocNotFound
})

export const ArtifactsActions = Action.group(ListDocSpaces, ListDocs, GetDoc, EditDoc)
