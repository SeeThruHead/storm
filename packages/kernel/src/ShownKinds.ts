import { Schema } from "effect"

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
  "lease",
  "other"
] as const

export const StoredKind = Schema.Literals(factKinds)

export type StoredKind = typeof StoredKind.Type

export const isStoredKind = (name: string): boolean => factKinds.some((kind) => kind === name)
