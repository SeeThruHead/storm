import { Effect } from "effect"
import { ArtifactsActions } from "./Actions.ts"
import { Artifacts } from "./Artifacts.ts"

export const handlers = ArtifactsActions.toLayer(
  Effect.gen(function* () {
    const artifacts = yield* Artifacts

    return ArtifactsActions.of({
      ListDocSpaces: () => artifacts.spaces,
      ListDocs: ({ space }) => artifacts.docs(space),
      GetDoc: ({ doc }) => artifacts.doc(doc),
      EditDoc: ({ doc, blocks }) => artifacts.edit(doc, blocks)
    })
  })
)
