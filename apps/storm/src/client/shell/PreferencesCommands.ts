import type { Definition } from "@storm/graph/Definition.ts"
import { Preferences } from "@storm/identity/Preference.ts"
import type { NodeName } from "@storm/kernel/Ids.ts"
import { Effect, Schema } from "effect"
import { define } from "./Commands.ts"
import { Live } from "./Live.ts"
import type { Viewer } from "./Live.ts"
import { StormApi } from "./StormApi.ts"

export const ownerOf = (graph: Definition): NodeName | null =>
  Object.values(graph.nodes).flatMap((node) => (node._tag === "Window" ? [node.owner] : []))[0] ?? null

const preferencesOf = (viewer: Viewer): Preferences => ({
  theme: viewer.theme,
  motion: viewer.motion,
  performance: viewer.performance
})

const saved = Effect.fn("PreferencesCommands.saved")(function* (change: (viewer: Viewer) => Preferences) {
  const live = yield* Live
  const { call } = yield* StormApi
  const state = yield* live.state.get
  const preferences = { ...preferencesOf(state.viewer), ...change(state.viewer) }
  yield* live.commands.preferencesLoaded(preferences)
  const person = ownerOf(state.graph)
  if (person === null) return
  yield* call("SetPreferences", { person, preferences }).pipe(
    Effect.tapCause((cause) => Effect.logWarning("Your settings were not saved", cause)),
    Effect.ignore
  )
})

export const setPreferences = define(
  "preferences.set",
  Schema.Struct({ preferences: Preferences }),
  ({ preferences }) => saved(() => preferences)
)

export const toggleTheme = define("theme.toggle", Schema.Struct({}), () =>
  saved((viewer) => ({ theme: viewer.theme === "dark" ? "light" : "dark" }))
)

export const togglePerformance = define("performance.toggle", Schema.Struct({}), () =>
  saved((viewer) => ({ performance: !viewer.performance }))
)

export const recordPreferences = define(
  "preferences.record",
  Schema.Struct({ preferences: Preferences }),
  ({ preferences }) => Effect.flatMap(Effect.service(Live), (live) => live.commands.preferencesLoaded(preferences))
)
