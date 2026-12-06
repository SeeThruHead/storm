import type { NodeName } from "@storm/kernel/Ids.ts"
import { Effect, Layer, Ref } from "effect"
import type { Redacted } from "effect"
import { Vault, VaultUnavailable } from "./Vault.ts"
import type { SecretName } from "./Vault.ts"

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
