import { assert, describe, it } from "@effect/vitest"
import { Principals } from "@storm/framework/Identity.ts"
import { nodeActor } from "@storm/kernel/Actor.ts"
import { owner } from "@storm/kernel/Actor.testing.ts"
import { NodeName } from "@storm/kernel/Ids.ts"
import { DateTime, Duration, Effect, Layer, Option, Redacted, Schema } from "effect"
import { SecureRandom } from "effect/crypto"
import { TestClock } from "effect/testing"
import { LoginRefused } from "./LoginCode.ts"
import { Logins, layer, tokenName, withCode } from "./Logins.ts"
import { Vault } from "./Vault.ts"
import * as VaultMemory from "./VaultMemory.ts"

const shane = NodeName.make("shane")

const lead = NodeName.make("storm-lead")

const roster = { owner: Option.some({ name: shane, actor: owner }), agents: [lead] }

const logins = layer(roster).pipe(Layer.provideMerge(VaultMemory.memory), Layer.provide(SecureRandom.layerWebCrypto))

const ownerToken = Effect.flatMap(Effect.service(Vault), (vault) => vault.read(shane, tokenName))

const oneOff = (code: string): string => `${code.slice(0, -1)}${code.endsWith("0") ? "1" : "0"}`

describe("logging a browser in as the owner", () => {
  it.effect("a code from the owner logs a browser in once, with the owner's token, and never again", () =>
    Effect.gen(function* () {
      const held = yield* Logins
      const code = yield* held.mintCode(owner)

      const first = yield* held.redeem(code)
      const again = yield* held.redeem(code)
      const token = yield* ownerToken

      assert.deepStrictEqual(Option.map(first, Redacted.value), Option.some(Redacted.value(token)))
      assert.isTrue(Option.isNone(again))
    }).pipe(Effect.provide(logins))
  )

  it.effect("a code a character off logs no one in and leaves the real code working", () =>
    Effect.gen(function* () {
      const held = yield* Logins
      const code = yield* held.mintCode(owner)

      const wrong = yield* held.redeem(oneOff(code))
      const empty = yield* held.redeem("")
      const right = yield* held.redeem(code)

      assert.isTrue(Option.isNone(wrong))
      assert.isTrue(Option.isNone(empty))
      assert.isTrue(Option.isSome(right))
    }).pipe(Effect.provide(logins))
  )

  it.effect("a code left unused for a minute no longer works", () =>
    Effect.gen(function* () {
      const held = yield* Logins
      const code = yield* held.mintCode(owner)
      yield* TestClock.adjust("60 seconds")

      const late = yield* held.redeem(code)

      assert.isTrue(Option.isNone(late))
    }).pipe(Effect.provide(logins))
  )

  it.effect("an agent can neither make a login code nor replace the owner's token", () =>
    Effect.gen(function* () {
      const held = yield* Logins

      const minted = yield* Effect.flip(held.mintCode(nodeActor(lead)))
      const rotated = yield* Effect.flip(held.rotate(nodeActor(lead)))

      assert.isTrue(Schema.is(LoginRefused)(minted))
      assert.isTrue(Schema.is(LoginRefused)(rotated))
    }).pipe(Effect.provide(logins))
  )

  it.effect("replacing the owner's token logs out every browser holding the old one, and codes give the new one", () =>
    Effect.gen(function* () {
      const held = yield* Logins
      const principals = yield* Principals
      const before = yield* ownerToken
      yield* held.rotate(owner)
      const after = yield* ownerToken
      const code = yield* held.mintCode(owner)

      const old = yield* principals.identify(before)
      const current = yield* principals.identify(after)
      const given = yield* held.redeem(code)

      assert.notStrictEqual(Redacted.value(after), Redacted.value(before))
      assert.isTrue(Option.isNone(old))
      assert.deepStrictEqual(current, Option.some(owner))
      assert.deepStrictEqual(Option.map(given, Redacted.value), Option.some(Redacted.value(after)))
    }).pipe(Effect.provide(logins))
  )

  it.effect("each agent and the owner hold their own token, and no token names anyone else", () =>
    Effect.gen(function* () {
      const principals = yield* Principals
      const vault = yield* Vault
      const leadToken = yield* vault.read(lead, tokenName)
      const token = yield* ownerToken

      const asLead = yield* principals.identify(leadToken)
      const asOwner = yield* principals.identify(token)
      const nobody = yield* principals.identify(Redacted.make("not-a-token"))

      assert.deepStrictEqual(asLead, Option.some(nodeActor(lead)))
      assert.deepStrictEqual(asOwner, Option.some(owner))
      assert.isTrue(Option.isNone(nobody))
    }).pipe(Effect.provide(logins))
  )
})

describe("the codes Storm holds", () => {
  it.prop(
    "minting a code drops every code that has expired and keeps every one still live",
    { ages: Schema.Array(Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 120 }))) },
    ({ ages }) => {
      const now = DateTime.makeUnsafe(1_800_000_000_000)

      const held = ages.map((age) => ({
        code: Redacted.make(`code-${age}`),
        expires: DateTime.addDuration(now, Duration.seconds(60 - age))
      }))

      const after = withCode(held, now, Redacted.make("fresh"))

      assert.deepStrictEqual(
        after.slice(0, -1).map((entry) => Redacted.value(entry.code)),
        ages.filter((age) => age < 60).map((age) => `code-${age}`)
      )
      assert.strictEqual(after.map((entry) => Redacted.value(entry.code)).at(-1), "fresh")
    }
  )
})

const alwaysOwner = layer({ ...roster, ownerAlways: true }).pipe(
  Layer.provideMerge(VaultMemory.memory),
  Layer.provide(SecureRandom.layerWebCrypto)
)

const callers = Effect.gen(function* () {
  const principals = yield* Principals
  const tokenless = yield* principals.tokenless
  const stranger = yield* principals.identify(Redacted.make("no one holds this"))

  return { tokenless, stranger }
})

describe("a Storm that assumes its owner", () => {
  it.effect("acts as the owner for a request with no token, and still refuses a token no one holds", () =>
    Effect.gen(function* () {
      const seen = yield* callers

      assert.deepStrictEqual(seen.tokenless, Option.some(owner))
      assert.isTrue(Option.isNone(seen.stranger))
    }).pipe(Effect.provide(alwaysOwner))
  )

  it.effect("does not assume anyone unless told to", () =>
    Effect.gen(function* () {
      const seen = yield* callers

      assert.isTrue(Option.isNone(seen.tokenless))
    }).pipe(Effect.provide(logins))
  )
})
