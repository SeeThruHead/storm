import { Effect, Option } from "effect"
import type { Schema, Scope } from "effect"
import * as Handle from "./Handle.ts"
import type { Host } from "./internal/dom.ts"
import { hosted } from "./internal/hosted.ts"
import { PartOnTypeId, PartTypeId, isInputPart, isPart, isSelectPart } from "./internal/parts.ts"
import type {
  InputPart as AnyInputPart,
  Part as AnyPart,
  PartOn,
  SelectPart as AnySelectPart,
} from "./internal/parts.ts"
import type { ViewScope } from "./internal/viewScope.ts"
import * as Props from "./internal/props.ts"
import type { InputPartAttributes, PartAttributes, SelectPartAttributes } from "./jsx-runtime.ts"

export type Part = AnyPart

export type InputPart = AnyInputPart

export type SelectPart = AnySelectPart

export type SelectAttributes = SelectPartAttributes

export type Attributes = PartAttributes

export type InputAttributes = InputPartAttributes

export const make = (attributes: Attributes): Part => ({ [PartTypeId]: attributes })

export const forInput = (attributes: InputAttributes): InputPart => ({
  [PartTypeId]: attributes,
  [PartOnTypeId]: "input",
})

export const forSelect = (attributes: SelectAttributes): SelectPart => ({
  [PartTypeId]: attributes,
  [PartOnTypeId]: "select",
})

export const Part: Schema.declare<Part> = Props.kind(isPart, Props.named("part"))

export const InputPart: Schema.declare<InputPart> = Props.kind(
  isInputPart,
  Props.named("input part"),
)

export const SelectPart: Schema.declare<SelectPart> = Props.kind(
  isSelectPart,
  Props.named("select part"),
)

type Elements = HTMLElementTagNameMap

export type HostPart<Tag extends keyof Elements> = PartOn<Tag>

const isOf =
  <Tag extends keyof Elements>(tag: Tag) =>
  (node: Host): node is Host & Elements[Tag] =>
    node.localName === tag

export const host = Effect.fnUntraced(function* <const Tag extends keyof Elements, R = never>(
  tag: Tag,
  run: (element: Elements[Tag]) => Effect.Effect<void, never, R>,
): Effect.fn.Return<HostPart<Tag>, never, ViewScope | Scope.Scope | Exclude<R, Scope.Scope>> {
  const handle = yield* Handle.make
  const isIt = isOf(tag)

  yield* Effect.forkScoped(
    hosted(handle, (node) =>
      Effect.forEach(Option.toArray(Option.liftPredicate(node, isIt)), run, { discard: true }),
    ),
    { startImmediately: true },
  )

  const part: HostPart<Tag> = { [PartTypeId]: { ref: handle }, [PartOnTypeId]: tag }

  return part
})
