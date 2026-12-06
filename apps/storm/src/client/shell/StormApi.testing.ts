import { Effect, Layer } from "effect"
import { RpcTest } from "effect/rpc"
import { identifiedAs } from "@storm/framework/Identity.testing.ts"
import { owner } from "@storm/kernel/Actor.testing.ts"
import { actions } from "../../contract.ts"
import * as Api from "../../server/Api.ts"
import * as Fakes from "../../server/Fakes.ts"
import { StormApi } from "./StormApi.ts"
import * as ScreensFake from "@storm/terminal/ScreensFake.ts"

export const layerFake = Layer.effect(
  StormApi,
  Effect.map(RpcTest.makeClient(actions, { flatten: true }), (call) => StormApi.of({ call }))
).pipe(Layer.provide([Api.handlers, identifiedAs(owner)]), Layer.provide(Fakes.layer))

export const screensFake = Layer.unwrap(Effect.map(ScreensFake.make, (fake) => fake.layer))
