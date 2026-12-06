import { SqliteClient } from "@effect/sql-sqlite-bun"
import { Duration, Layer } from "effect"
import { SingleRunner } from "effect/cluster"
import { Digest } from "effect/crypto"

export const sqlite = (filename: string) =>
  SingleRunner.layer({
    runnerStorage: "memory",
    shardingConfig: {
      entityMessagePollInterval: Duration.millis(50),
      entityTerminationTimeout: Duration.millis(100)
    }
  }).pipe(Layer.provide(SqliteClient.layer({ filename })), Layer.provide(Digest.layerWebCrypto))
