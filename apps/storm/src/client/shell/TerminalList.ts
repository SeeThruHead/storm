import { Effect } from "effect"
import { Live } from "./Live.ts"
import { StormApi } from "./StormApi.ts"

export const refreshTerminals = Effect.gen(function* () {
  const { call } = yield* StormApi
  const live = yield* Live
  const terminals = yield* call("ListTerminals", {})
  yield* live.commands.terminalsLoaded(terminals)
}).pipe(
  Effect.tapCause((cause) => Effect.logWarning("Could not list terminals", cause)),
  Effect.ignore
)
