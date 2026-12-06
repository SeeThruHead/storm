import { Effect } from "effect"
import { IdentityActions } from "./Actions.ts"
import { PreferencesStore } from "./PreferencesStore.ts"

export const handlers = IdentityActions.toLayer(
  Effect.gen(function* () {
    const store = yield* PreferencesStore

    return IdentityActions.of({
      WatchPreferences: ({ person }) => store.watch(person),
      SetPreferences: ({ person, preferences }) => store.set(person, preferences)
    })
  })
)
