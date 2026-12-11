import { EntryId, SessionId } from "@storm/kernel/Ids.ts"
import { StoreSecret as StoreSecretAction } from "@storm/sessions/Actions.ts"
import { Effect, Redacted, Schema } from "effect"
import { Command } from "effect/ui"
import { StormApi } from "./StormApi.ts"

const stored = ""

export class StoreSecret extends Command.Service<StoreSecret>()("storm/client/StoreSecret", {
  args: { session: SessionId, request: EntryId, value: Schema.Redacted(Schema.String) },
  success: Schema.String,
  mode: "concurrent"
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const { call } = yield* StormApi

      return ({ session, request, value }) =>
        Redacted.value(value) === ""
          ? Effect.succeed(stored)
          : call(StoreSecretAction._tag, { session, request, value }).pipe(
              Effect.as(stored),
              Effect.catchTag("NotWiredToWindow", (refused) => Effect.succeed(refused.message)),
              Effect.catchCause((cause) => Effect.as(Effect.logWarning("Could not store the secret", cause), stored))
            )
    })
  )
}
