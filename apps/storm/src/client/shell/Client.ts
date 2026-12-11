import { Layer } from "effect"
import { AtomRegistry } from "effect/reactivity"
import type { Screens } from "@storm/terminal/Screen.ts"
import type { Registry } from "./Component.ts"
import { slotLayer } from "./Component.ts"
import * as Feed from "./Feed.ts"
import { Live } from "./Live.ts"
import * as OutboxSender from "./OutboxSender.ts"
import * as OutboxStore from "./OutboxStore.ts"
import * as PressQueue from "./PressQueue.ts"
import { Run } from "./Run.ts"
import { StoreSecret } from "./StoreSecret.ts"
import type { StormApi } from "./StormApi.ts"

export const layer = <E>({
  registry,
  api,
  screens
}: {
  readonly registry: Registry
  readonly api: Layer.Layer<StormApi, E>
  readonly screens: Layer.Layer<Screens>
}) =>
  slotLayer(registry).pipe(
    Layer.provideMerge(Layer.mergeAll(Run.layer, StoreSecret.layer, Feed.layer, PressQueue.layer)),
    Layer.provideMerge(OutboxSender.layer),
    Layer.provide(OutboxStore.layerBrowser),
    Layer.provideMerge(Live.layer),
    Layer.provideMerge(AtomRegistry.layer),
    Layer.provideMerge(api),
    Layer.provideMerge(screens)
  )
