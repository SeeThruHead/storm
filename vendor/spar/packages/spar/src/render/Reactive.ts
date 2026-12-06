import { Effect } from "effect"
import { isComponent, nameOf } from "./internal/component.ts"
import { inContext } from "./internal/context.ts"
import { drawingNow } from "./internal/drawing.ts"
import { keyed } from "./internal/element.ts"
import type { Drawn, Element, Mounted } from "./internal/element.ts"
import * as Cell from "./internal/cell.ts"
import { drawnPlainly } from "./internal/inspect.ts"
import { map, succeed } from "./internal/reactive.ts"
import { RowKey } from "./internal/viewScope.ts"
import type { Reactive } from "./internal/reactive.ts"
import { child } from "./internal/viewParts.ts"
import type { Built, Mountable, View } from "./View.ts"

export { fromAtom, fromRef, fromStream, make, map, succeed, zip } from "./internal/reactive.ts"
export type { Reactive } from "./internal/reactive.ts"
export { DuplicateKey } from "./internal/render.ts"

export const mapBy = <A, Props, R = never>(
  key: (item: A) => string,
  component: Mountable<Props, never, R>,
  toProps: (item: Reactive<A>, key: string) => Props,
) =>
  Effect.fnUntraced(function* (list: Reactive<ReadonlyArray<A>>) {
    const context = yield* Effect.context<R>()
    const listed = { items: list, key }
    const mounted: Mounted<A> = {
      ...listed,
      kind: "mounted",
      mount: (id, item) =>
        inContext(Effect.provideService(child(component, toProps(item, id)), RowKey, id), context),
    }
    if (isComponent(component)) return keyed(mounted)

    const told = ([id, first]: readonly [string, A]): Drawn<A> | Mounted<A> => {
      const props = toProps(succeed(first), id)
      if (
        !drawsPlainly(
          component,
          drawingNow(context, () => component(props)),
        )
      )
        return mounted

      return {
        ...listed,
        kind: "drawn",
        draw: (rowKey, item) =>
          drawingNow(context, () => {
            const given = toProps(item, rowKey)

            return drawnPlainly(component, nameOf(component), given, component(given))
          }),
      }
    }
    const found = Cell.make<Drawn<A> | Mounted<A>>(mounted)
    const isFound = Cell.make(false)

    return keyed({
      ...listed,
      kind: "told by its first row",
      tell: (wanted) => {
        if (isFound.read()) return found.read()

        wanted.slice(0, 1).forEach((first) => {
          found.write(told(first))
          isFound.write(true)
        })

        return found.read()
      },
    })
  })

const drawsPlainly = <Props, R>(
  _component: View<Props> | Built<Props, never, R>,
  made: unknown,
): _component is View<Props> => !Effect.isEffect(made)

const shown: ReadonlyArray<"shown"> = ["shown"]

export const when =
  <Props, R = never>(component: Mountable<Props, never, R>, props: Props) =>
  (condition: Reactive<boolean>): Effect.Effect<Element, never, R> =>
    Effect.map(Effect.context<R>(), (context) =>
      keyed({
        kind: "mounted",
        items: map(condition, (on) => (on ? shown : [])),
        key: (only: "shown") => only,
        mount: () => inContext(child(component, props), context),
      }),
    )
