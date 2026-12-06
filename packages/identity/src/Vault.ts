import type { NodeName } from "@storm/kernel/Ids.ts"
import { Context, Effect, FileSystem, Layer, Path, Redacted, Ref, Schema } from "effect"

export const SecretName = Schema.String.check(Schema.isPattern(/^[a-z][a-z0-9_-]{0,63}$/)).pipe(
  Schema.brand("SecretName")
)
export type SecretName = typeof SecretName.Type

export class VaultUnavailable extends Schema.TaggedError<VaultUnavailable, { readonly brand: unique symbol }>()(
  "VaultUnavailable",
  { message: Schema.String }
) {}

export class Vault extends Context.Service<
  Vault,
  {
    readonly path: (agent: NodeName, name: SecretName) => string
    readonly put: (agent: NodeName, name: SecretName, value: Redacted.Redacted) => Effect.Effect<void, VaultUnavailable>
    readonly read: (agent: NodeName, name: SecretName) => Effect.Effect<Redacted.Redacted, VaultUnavailable>
  }
>()("@storm/identity/Vault") {}

const ownerOnly = 0o600

const ownerOnlyFolder = 0o700

const unavailable = (error: { readonly message: string }) => new VaultUnavailable({ message: error.message })

export const files = (root: string) =>
  Layer.effect(
    Vault,
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const paths = yield* Path.Path

      const path = (agent: NodeName, name: SecretName) => paths.join(root, agent, name)

      const put = Effect.fn("Vault.put")(function* (agent: NodeName, name: SecretName, value: Redacted.Redacted) {
        yield* fs.makeDirectory(paths.join(root, agent), { recursive: true, mode: ownerOnlyFolder })
        yield* fs.writeFileString(path(agent, name), Redacted.value(value), { mode: ownerOnly })
        yield* fs.chmod(path(agent, name), ownerOnly)
      }, Effect.mapError(unavailable))

      const read = Effect.fn("Vault.read")(function* (agent: NodeName, name: SecretName) {
        const text = yield* fs.readFileString(path(agent, name))

        return Redacted.make(text)
      }, Effect.mapError(unavailable))

      return Vault.of({ path, put, read })
    })
  )

const memoryPath = (agent: NodeName, name: SecretName) => `memory:${agent}/${name}`

export const memory = Layer.effect(
  Vault,
  Effect.gen(function* () {
    const kept = yield* Ref.make<ReadonlyMap<string, Redacted.Redacted>>(new Map())

    return Vault.of({
      path: memoryPath,
      put: (agent, name, value) => Ref.update(kept, (all) => new Map([...all, [memoryPath(agent, name), value]])),
      read: (agent, name) =>
        Ref.get(kept).pipe(
          Effect.flatMap((all) => Effect.fromNullishOr(all.get(memoryPath(agent, name)))),
          Effect.mapError(() => new VaultUnavailable({ message: `No secret named ${name} for ${agent}` }))
        )
    })
  })
)
