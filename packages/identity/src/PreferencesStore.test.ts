import { BunServices } from "@effect/platform-bun"
import { describe, expect, it } from "@effect/vitest"
import { FactId, NodeName } from "@storm/kernel/Ids.ts"
import { FactKind, Seq } from "@storm/primitives/Fact.ts"
import type { StoredFact } from "@storm/primitives/Fact.ts"
import { FactLog } from "@storm/primitives/FactLog.ts"
import { FactLogRepo } from "@storm/primitives/FactLogRepo.ts"
import { DateTime, Effect, FileSystem, HashMap, Layer, Option, Schema, Stream } from "effect"
import { SecureRandom } from "effect/crypto"
import { Preferences } from "./Preference.ts"
import { PreferencesSet, PreferencesStore, facts, memory, preferencesSet, remembered } from "./PreferencesStore.ts"

const shane = NodeName.make("shane")

const encode = Schema.encodeSync(Schema.toCodecJson(PreferencesSet))

const Setting = Schema.Struct({ person: Schema.Literals(["shane", "sam"]), preferences: Preferences })

const factOf = (setting: typeof Setting.Type, index: number): StoredFact => ({
  seq: Seq.make(index + 1),
  id: FactId.make(`01900000-0000-7000-8000-${String(index).padStart(12, "0")}`),
  at: DateTime.makeUnsafe(index),
  kind: preferencesSet,
  data: encode({ person: NodeName.make(setting.person), preferences: setting.preferences })
})

const factsIn = (filename: string) =>
  facts.pipe(
    Layer.provideMerge(FactLog.layer([]).pipe(Layer.provide(FactLogRepo.sqlite(filename)))),
    Layer.provide(SecureRandom.layerWebCrypto)
  )

const firstSeen = (person: NodeName) =>
  Effect.flatMap(Effect.service(PreferencesStore), (store) => Stream.runHead(store.watch(person)))

describe("PreferencesStore", () => {
  it.prop(
    "the newest preferences set for each person are the ones remembered",
    { settings: Schema.Array(Setting) },
    ({ settings }) => {
      const everyone = settings.map(factOf).reduce(remembered, HashMap.empty())
      const newest = (person: string) => settings.findLast((setting) => setting.person === person)?.preferences

      expect(Option.getOrUndefined(HashMap.get(everyone, NodeName.make("shane")))).toEqual(newest("shane"))
      expect(Option.getOrUndefined(HashMap.get(everyone, NodeName.make("sam")))).toEqual(newest("sam"))
    }
  )

  it("ignores facts of other kinds", () => {
    const other = { ...factOf({ person: "shane", preferences: { theme: "light" } }, 0), kind: FactKind.make("other") }

    expect(HashMap.size(remembered(HashMap.empty(), other))).toBe(0)
  })

  it.effect("someone who never set anything sees no preferences", () =>
    Effect.gen(function* () {
      const seen = yield* firstSeen(shane)

      expect(seen).toEqual(Option.some({}))
    }).pipe(Effect.provide(memory))
  )

  it.live("keeps a person's preferences across a restart", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const directory = yield* fs.makeTempDirectoryScoped()
      const filename = `${directory}/facts.db`

      yield* Effect.flatMap(Effect.service(PreferencesStore), (store) =>
        store.set(shane, { theme: "light", motion: "reduce" })
      ).pipe(Effect.provide(factsIn(filename)))
      const after = yield* firstSeen(shane).pipe(Effect.provide(factsIn(filename)))
      const someoneElse = yield* firstSeen(NodeName.make("sam")).pipe(Effect.provide(factsIn(filename)))

      expect(after).toEqual(Option.some({ theme: "light", motion: "reduce" }))
      expect(someoneElse).toEqual(Option.some({}))
    }).pipe(Effect.scoped, Effect.provide(BunServices.layer))
  )
})
