export const factKinds = [
  "ticket",
  "room",
  "pr",
  "deploy",
  "doc",
  "message",
  "queue",
  "node",
  "error",
  "session",
  "terminal",
  "mark",
  "other"
] as const

export const timelineCategories = ["message", "tool", "code", "ci", "ask", "error", "deploy", "plan"] as const

export const isReservedKind = (name: string): boolean =>
  factKinds.some((kind) => kind === name) || timelineCategories.some((category) => category === name)
