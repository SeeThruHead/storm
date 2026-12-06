import { CurrentActor } from "@storm/framework/Identity.ts"
import type { NodeName } from "@storm/kernel/Ids.ts"
import { Effect, Option, Stream } from "effect"
import { IdentityActions } from "./Actions.ts"
import { Logins } from "./Logins.ts"
import { PreferencesRefused } from "./Preference.ts"
import { PreferencesStore } from "./PreferencesStore.ts"
import { whose } from "./Owner.ts"

const refused = new PreferencesRefused({ message: "You can only change your own settings." })

const ownedBy = (caller: Option.Option<NodeName>, named: NodeName | undefined): Option.Option<NodeName> =>
  Option.filter(caller, (person) => named === undefined || named === person)

export const handlers = IdentityActions.toLayer(
  Effect.gen(function* () {
    const store = yield* PreferencesStore
    const logins = yield* Logins

    return IdentityActions.of({
      WatchPreferences: ({ person }) =>
        Stream.unwrap(
          Effect.map(Effect.service(CurrentActor), (caller) =>
            Option.match(ownedBy(whose(caller), person), {
              onNone: () => Stream.make({}),
              onSome: store.watch
            })
          )
        ),
      SetPreferences: ({ person, preferences }) =>
        Effect.flatMap(Effect.service(CurrentActor), (caller) =>
          Effect.fromOption(ownedBy(whose(caller), person)).pipe(
            Effect.mapError(() => refused),
            Effect.flatMap((owner) => store.set(owner, preferences))
          )
        ),
      MintLoginCode: () => Effect.flatMap(Effect.service(CurrentActor), logins.mintCode),
      RotateOwnerToken: () => Effect.flatMap(Effect.service(CurrentActor), logins.rotate),
      WhoAmI: () => Effect.service(CurrentActor)
    })
  })
)
