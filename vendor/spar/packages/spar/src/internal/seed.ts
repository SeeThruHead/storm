import { Context } from "effect"
import type { Schema } from "effect"

export const Seed = Context.Reference<Readonly<Record<string, Schema.Json>>>("spar/Store/Seed", {
  defaultValue: () => ({}),
})
