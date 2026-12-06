import { Layer } from "effect"
import type { Screens } from "@storm/terminal/Screen.ts"
import type { Registry } from "./Component.ts"
import { mountFrom } from "./Component.ts"
import * as Feed from "./Feed.ts"
import * as PressQueue from "./PressQueue.ts"
import * as OutboxSender from "./OutboxSender.ts"
import * as OutboxStore from "./OutboxStore.ts"
import { Live } from "./Live.ts"
import * as Sdk from "./Sdk.ts"
import type { StormApi } from "./StormApi.ts"

export const layer = <E>(registry: Registry, api: Layer.Layer<StormApi, E>, screens: Layer.Layer<Screens>) =>
  Layer.mergeAll(Sdk.layer(mountFrom(registry)), Feed.layer, PressQueue.layer).pipe(
    Layer.provideMerge(OutboxSender.layer),
    Layer.provide(OutboxStore.layerBrowser),
    Layer.provideMerge(Live.layer),
    Layer.provideMerge(api),
    Layer.provide(screens)
  )
