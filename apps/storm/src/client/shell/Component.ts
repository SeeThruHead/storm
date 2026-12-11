import type { Screens } from "@storm/terminal/Screen.ts"
import { Context, Effect, Layer, Option, Schema } from "effect"
import type { AtomRegistry } from "effect/reactivity"
import type { View } from "effect/ui"
import { Component, Feature } from "effect/ui"
import { Html } from "effect/ui/html"
import { Broken } from "./Broken.ts"
import type { Needs } from "./Commands.ts"
import { ComponentName, Placement } from "./Layout.ts"
import type { Run } from "./Run.ts"
import type { StoreSecret } from "./StoreSecret.ts"

export const Placed = Schema.Struct({ options: Schema.Unknown })

export type Placed = typeof Placed.Type

export type PlacedNeeds = AtomRegistry.AtomRegistry | Needs | Run | Screens | Slot | StoreSecret

export type Registered = {
  readonly name: ComponentName
  readonly component: Component.Mountable<Placed, never, PlacedNeeds>
}

export type Registry = ReadonlyArray<Registered>

export const register = (name: string, component: Component.Mountable<Placed, never, PlacedNeeds>): Registered => ({
  name: ComponentName.make(name),
  component
})

export const withOptions = <O, I, M, R>(
  h: Html.H<M>,
  { name, options, given }: { readonly name: string; readonly options: Schema.Codec<O, I>; readonly given: unknown },
  view: (decoded: O) => View.Content<M, R>
) =>
  Option.match(Schema.decodeUnknownOption(options)(given ?? {}), {
    onNone: () => Broken(h, { name, problem: "Its options do not fit what it takes." }),
    onSome: view
  })

const SlotProps = Schema.Struct({ placement: Placement })

type SlotProps = typeof SlotProps.Type

export class Slot extends Feature.Service<Slot>()("Slot", { props: SlotProps }) {}

const waiting = <M>(h: Html.H<M>) => h.span.attr("hidden", "")

export const placed = <M>(h: Html.H<M>, placement: Placement, key: string = placement.component) =>
  Slot.render(h, { key, props: { placement }, fallback: () => waiting(h) })

const notRegistered = "No component is registered by this name."

export const slotsFrom = (registry: Registry) =>
  Html.component({ name: "Slot", props: SlotProps, model: Schema.Null, message: Schema.Never }).make({
    init: () => null,
    update: {},
    view: (h) => {
      const { component, options } = h.props.placement

      return Option.match(Option.fromNullishOr(registry.find((entry) => entry.name === component)), {
        onNone: () => Broken(h, { name: component, problem: notRegistered }),
        onSome: (entry) => entry.component(h, { props: { options } })
      })
    }
  })

const selfPlacing = ({
  registry,
  context
}: {
  readonly registry: Registry
  readonly context: Context.Context<Exclude<PlacedNeeds, Slot>>
}): Feature.Implementation<SlotProps, never> => {
  const implementation: Feature.Implementation<SlotProps, never> = {
    component: slotsFrom(registry).pipe(
      Component.provide(Layer.suspend(() => Layer.succeedContext(Context.add(context, Slot, implementation))))
    ),
    context: Context.empty()
  }

  return implementation
}

export const slotLayer = (registry: Registry): Layer.Layer<Slot, never, Exclude<PlacedNeeds, Slot>> =>
  Layer.effect(
    Slot,
    Effect.map(Effect.context<Exclude<PlacedNeeds, Slot>>(), (context) => selfPlacing({ registry, context }))
  )
