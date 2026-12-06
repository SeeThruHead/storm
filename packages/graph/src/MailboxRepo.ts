import { SqliteClient } from "@effect/sql-sqlite-bun"
import { Duration, Layer } from "effect"
import { SingleRunner, TestRunner } from "effect/cluster"
import { Digest } from "effect/crypto"
import { DeliveryTries } from "./TriesRepo.ts"

const runner = SingleRunner.layer({
  runnerStorage: "memory",
  shardingConfig: {
    entityMessagePollInterval: Duration.millis(50),
    entityTerminationTimeout: Duration.millis(100)
  }
}).pipe(Layer.provide(Digest.layerWebCrypto))

export const sqlite = (filename: string) =>
  Layer.merge(runner, DeliveryTries.layer).pipe(Layer.provide(SqliteClient.layer({ filename })))

export const memory = Layer.merge(TestRunner.layer, DeliveryTries.memory)
