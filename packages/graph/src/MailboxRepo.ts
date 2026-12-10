import { SqliteClient } from "@effect/sql-sqlite-bun"
import { Duration, Layer } from "effect"
import { RunnerHealth, Runners, RunnerStorage, Sharding, ShardingConfig, TestRunner } from "effect/cluster"
import { Digest } from "effect/crypto"
import * as LoggedMessageStorage from "./LoggedMessageStorage.ts"
import { DeliveryTries } from "./TriesRepo.ts"

const runner = Sharding.layer.pipe(
  Layer.provideMerge(Runners.layerNoop),
  Layer.provideMerge(LoggedMessageStorage.layer),
  Layer.provide([RunnerStorage.layerMemory, RunnerHealth.layerNoop]),
  Layer.provide(
    ShardingConfig.layer({
      entityMessagePollInterval: Duration.millis(50),
      entityTerminationTimeout: Duration.millis(100)
    })
  ),
  Layer.provide(Digest.layerWebCrypto)
)

export const sqlite = (filename: string) =>
  Layer.merge(runner, DeliveryTries.layer).pipe(Layer.provide(SqliteClient.layer({ filename })))

export const memory = Layer.merge(TestRunner.layer, DeliveryTries.memory)
