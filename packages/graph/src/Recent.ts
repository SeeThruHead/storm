import type { Flow } from "./Flow.ts"

type Sent = Extract<Flow, { readonly _tag: "MessageSent" }>

export type Recent = ReadonlyArray<Sent>

export const kept = 500

export const none: Recent = []

export const step = (recent: Recent, flow: Flow): Recent =>
  flow._tag === "MessageSent" ? [...recent, flow].slice(-kept) : recent

const isAmong =
  (recent: Recent) =>
  (message: Sent): boolean =>
    message.id === undefined || !recent.some((each) => each.id === message.id)

export const withUnopened = (recent: Recent, unopened: ReadonlyArray<Sent>): Recent => {
  const older = unopened.filter(isAmong(recent))
  return [...older, ...recent]
}
