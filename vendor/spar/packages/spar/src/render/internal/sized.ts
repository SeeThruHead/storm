import { Effect, Option, Queue, Stream, SubscriptionRef } from "effect"
import type { Host } from "./dom.ts"
import { HandleTypeId } from "./handle.ts"
import type { Handle } from "./handle.ts"

export type Size = {
  readonly width: number
  readonly height: number
  readonly scrollWidth: number
  readonly scrollHeight: number
}

export const unmeasured: Size = { width: 0, height: 0, scrollWidth: 0, scrollHeight: 0 }

export const sizeOf = (node: Host): Size => ({
  width: node.clientWidth,
  height: node.clientHeight,
  scrollWidth: node.scrollWidth,
  scrollHeight: node.scrollHeight,
})

const watched = (node: Host): Stream.Stream<Size> =>
  Stream.callback<Size>((queue) =>
    Effect.acquireRelease(
      Effect.sync(() => {
        const told = (): void => {
          Queue.offerUnsafe(queue, sizeOf(node))
        }
        const resized = new ResizeObserver(told)
        const added = new MutationObserver((changes) => {
          changes
            .flatMap((change) => Array.from(change.addedNodes))
            .filter((child): child is Element => child instanceof Element)
            .forEach((child) => resized.observe(child))
          told()
        })

        resized.observe(node)
        Array.from(node.children).forEach((child) => resized.observe(child))
        added.observe(node, { childList: true })
        told()

        return { resized, added }
      }),
      ({ resized, added }) =>
        Effect.sync(() => {
          resized.disconnect()
          added.disconnect()
        }),
    ),
  )

export const sizes = (self: Handle): Stream.Stream<Size> =>
  SubscriptionRef.changes(self[HandleTypeId]).pipe(
    Stream.switchMap((node) => Option.match(node, { onNone: () => Stream.empty, onSome: watched })),
  )
