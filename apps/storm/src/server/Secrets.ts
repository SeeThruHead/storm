import { SecretName as VaultName, Vault, files } from "@storm/identity/Vault.ts"
import { SecretNotStored, SecretStore } from "@storm/sessions/agent/Asks.ts"
import { Effect, Layer } from "effect"

export const layer = (root: string) =>
  Layer.effect(
    SecretStore,
    Effect.map(Effect.service(Vault), (vault) =>
      SecretStore.of({
        path: (agent, name) => vault.path(agent, VaultName.make(name)),
        put: (agent, name, value) =>
          vault
            .put(agent, VaultName.make(name), value)
            .pipe(Effect.mapError((failed) => new SecretNotStored({ message: failed.message })))
      })
    )
  ).pipe(Layer.provide(files(root)))
