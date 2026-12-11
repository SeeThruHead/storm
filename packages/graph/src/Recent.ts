import { Flow, type MessageSent } from "./Flow.ts"

export type Recent = ReadonlyArray<MessageSent>

export const kept = 500

export const none: Recent = []

const isSent = Flow.isAnyOf(["MessageSent"])

export const step = (recent: Recent, flow: Flow): Recent => (isSent(flow) ? [...recent, flow].slice(-kept) : recent)

const isAmong =
  (recent: Recent) =>
  (message: MessageSent): boolean =>
    message.id === undefined || !recent.some((each) => each.id === message.id)

export const withUnopened = (recent: Recent, unopened: ReadonlyArray<MessageSent>): Recent => {
  const older = unopened.filter(isAmong(recent))

  return [...older, ...recent]
}
