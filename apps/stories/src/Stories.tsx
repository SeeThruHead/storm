import { Effect } from "effect"
import { View } from "spar"
import { page } from "./Shell.ts"

export const Stories = Effect.fn("Stories")(
  function* () {
    return { page: yield* page }
  },
  Effect.map(View.of((props) => <>{props.page}</>))
)
