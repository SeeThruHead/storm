import { FactId, NodeName, generateId } from "@storm/kernel/Ids.ts"
import { FactKind, start } from "@storm/primitives/Fact.ts"
import type { StoredFact } from "@storm/primitives/Fact.ts"
import { FactLog } from "@storm/primitives/FactLog.ts"
import { Context, DateTime, Effect, HashMap, Layer, Option, Schema, Stream, SubscriptionRef } from "effect"
import { SecureRandom } from "effect/crypto"
import { Preferences, PreferencesUnsaved } from "./Preference.ts"

export const preferencesSet = FactKind.make("person.preferences-set")

export const PreferencesSet = Schema.Struct({ person: NodeName, preferences: Preferences })

type Everyone = HashMap.HashMap<NodeName, Preferences>

const same = Schema.toEquivalence(Preferences)

const decodeSet = Schema.decodeUnknownOption(Schema.toCodecJson(PreferencesSet))

const encodeSet = Schema.encodeEffect(Schema.toCodecJson(PreferencesSet))

export const remembered = (everyone: Everyone, fact: StoredFact): Everyone =>
  fact.kind === preferencesSet
    ? Option.match(decodeSet(fact.data), {
        onNone: () => everyone,
        onSome: ({ person, preferences }) => HashMap.set(everyone, person, preferences)
      })
    : everyone

export class PreferencesStore extends Context.Service<
  PreferencesStore,
  {
    readonly watch: (person: NodeName) => Stream.Stream<Preferences>
    readonly set: (person: NodeName, preferences: Preferences) => Effect.Effect<Preferences, PreferencesUnsaved>
  }
>()("@storm/identity/PreferencesStore") {}

const watching = (everyone: SubscriptionRef.SubscriptionRef<Everyone>) => (person: NodeName) =>
  SubscriptionRef.changes(everyone).pipe(
    Stream.map((all) => Option.getOrElse(HashMap.get(all, person), () => ({}))),
    Stream.changesWith(same)
  )

export const memory = Layer.effect(
  PreferencesStore,
  Effect.gen(function* () {
    const everyone = yield* SubscriptionRef.make<Everyone>(HashMap.empty())

    return PreferencesStore.of({
      watch: watching(everyone),
      set: (person, preferences) =>
        Effect.as(SubscriptionRef.update(everyone, HashMap.set(person, preferences)), preferences)
    })
  })
)

export const facts = Layer.effect(
  PreferencesStore,
  Effect.gen(function* () {
    const log = yield* FactLog
    const random = yield* SecureRandom.SecureRandom
    const past = yield* log.after(start, Number.MAX_SAFE_INTEGER)
    const everyone = yield* SubscriptionRef.make(past.reduce(remembered, HashMap.empty<NodeName, Preferences>()))

    const set = Effect.fn("PreferencesStore.set")(function* (person: NodeName, preferences: Preferences) {
      const id = yield* generateId(FactId).pipe(Effect.provideService(SecureRandom.SecureRandom, random))
      const at = yield* DateTime.now
      const data = yield* encodeSet({ person, preferences }).pipe(Effect.orDie)
      yield* log
        .append([{ id, at, kind: preferencesSet, data }])
        .pipe(Effect.mapError(() => new PreferencesUnsaved({ message: "Your settings could not be saved." })))
      yield* SubscriptionRef.update(everyone, HashMap.set(person, preferences))

      return preferences
    })

    return PreferencesStore.of({ watch: watching(everyone), set })
  })
)
