import type { DocSlug, DocSpaceId } from "@storm/kernel/Ids.ts"
import { Context } from "effect"
import type { Effect } from "effect"
import type { Block, Doc, DocNotFound, DocSpace, DocSpaceNotFound, DocSummary } from "./Doc.ts"

export class Artifacts extends Context.Service<
  Artifacts,
  {
    readonly spaces: Effect.Effect<ReadonlyArray<DocSpace>>
    readonly docs: (space: DocSpaceId) => Effect.Effect<ReadonlyArray<DocSummary>, DocSpaceNotFound>
    readonly doc: (doc: DocSlug) => Effect.Effect<Doc, DocNotFound>
    readonly edit: (doc: DocSlug, blocks: ReadonlyArray<Block>) => Effect.Effect<Doc, DocNotFound>
  }
>()("@storm/artifacts/Artifacts") {}
