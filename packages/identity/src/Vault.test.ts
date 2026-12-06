import { BunServices } from "@effect/platform-bun"
import { describe, expect, it } from "@effect/vitest"
import { NodeName } from "@storm/kernel/Ids.ts"
import { Effect, FileSystem, Layer, Redacted, Schema } from "effect"
import { SecretName, Vault, files } from "./Vault.ts"
import { memory } from "./VaultMemory.ts"

const agent = NodeName.make("storm-pm")

const name = SecretName.make("gitea_token")

const value = Redacted.make("s3cret-value")

const isSecretName = Schema.is(SecretName)

describe("Vault", () => {
  it.effect("keeps a secret in a file only its owner can read, and reads it back", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const root = yield* fs.makeTempDirectoryScoped()
      const vault = yield* Effect.provide(Effect.service(Vault), files(root))

      yield* vault.put(agent, name, value)
      const back = yield* vault.read(agent, name)
      const info = yield* fs.stat(vault.path(agent, name))

      expect(vault.path(agent, name)).toBe(`${root}/storm-pm/gitea_token`)
      expect(Redacted.value(back)).toBe("s3cret-value")
      expect(info.mode & 0o777).toBe(0o600)
    }).pipe(Effect.scoped, Effect.provide(BunServices.layer))
  )

  it("refuses a name that could leave the agent's folder", () => {
    expect(isSecretName("../escape")).toBe(false)
    expect(isSecretName("a/b")).toBe(false)
    expect(isSecretName("gitea_token")).toBe(true)
  })

  it.effect("in memory, reads back what was put and fails for what was not", () =>
    Effect.gen(function* () {
      const vault = yield* Vault

      yield* vault.put(agent, name, value)
      const back = yield* vault.read(agent, name)
      const missing = yield* Effect.flip(vault.read(agent, SecretName.make("other")))

      expect(Redacted.value(back)).toBe("s3cret-value")
      expect(missing._tag).toBe("VaultUnavailable")
    }).pipe(Effect.provide(Layer.fresh(memory)))
  )
})
