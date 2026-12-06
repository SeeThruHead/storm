import type { Actor } from "@storm/kernel/Actor.ts"
import { Effect, Layer } from "effect"
import { CurrentActor, Identified } from "./Identity.ts"

export const identifiedAs = (actor: Actor) =>
  Layer.succeed(Identified, (handled) => Effect.provideService(handled, CurrentActor, actor))
