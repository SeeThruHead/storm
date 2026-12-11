import { Effect, Option, Schema } from "effect"
import type { Scope } from "effect"
import { View } from "spar"
import type { Element } from "spar"
import { ComponentName } from "./Layout.ts"
import type { Placement } from "./Layout.ts"
import { Broken } from "./Broken.tsx"
import type { Sdk } from "./Sdk.ts"

export type Spec<Options, I, A extends { readonly _tag: string }, PI, R extends Sdk> = {
  readonly name: string
  readonly options: Schema.Codec<Options, I>
  readonly publishes: Schema.Codec<A, PI>
  readonly view: View.Mountable<{ readonly options: Options }, never, R>
}

export type Registered = {
  readonly name: ComponentName
  readonly mount: (options: unknown) => Effect.Effect<Element, never, Sdk | Scope.Scope>
}

export const noEvents = Schema.Union([Schema.TaggedStruct("None", {})])

export const define = <Options, I, A extends { readonly _tag: string }, PI, R extends Sdk = never>(
  spec: Spec<Options, I, A, PI, R>
) => {
  const name = ComponentName.make(spec.name)
  const decode = Schema.decodeUnknownEffect(spec.options)

  const mount = (options: unknown) =>
    decode(options ?? {}).pipe(
      Effect.matchEffect({
        onFailure: (problem) => View.mount(Broken, { name: spec.name, problem: problem.message }),
        onSuccess: (decoded) => View.mount(spec.view, { options: decoded })
      })
    )

  return { name: spec.name, publishes: spec.publishes, registered: { name, mount } }
}

export type Registry = ReadonlyArray<Registered>

export const mountFrom =
  (registry: Registry) =>
  (placement: Placement): Effect.Effect<Element, never, Sdk | Scope.Scope> =>
    Option.match(Option.fromNullishOr(registry.find((entry) => entry.name === placement.component)), {
      onNone: () =>
        View.mount(Broken, { name: placement.component, problem: "No component is registered by this name." }),
      onSome: (entry) => entry.mount(placement.options)
    })
