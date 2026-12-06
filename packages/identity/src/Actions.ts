import * as Action from "@storm/framework/Action.ts"
import { NodeName } from "@storm/kernel/Ids.ts"
import { Schema } from "effect"
import { Preferences, PreferencesUnsaved } from "./Preference.ts"

export const WatchPreferences = Action.stream("WatchPreferences", {
  description: "A person's own settings (theme, motion, widgets) now and each time they change, on any device.",
  payload: Schema.Struct({ person: NodeName }),
  success: Preferences,
  error: Schema.Never
})

export const SetPreferences = Action.command("SetPreferences", {
  description: "Replace a person's own settings. They follow the person to every device.",
  payload: Schema.Struct({ person: NodeName, preferences: Preferences }),
  success: Preferences,
  error: PreferencesUnsaved
})

export const IdentityActions = Action.group(WatchPreferences, SetPreferences)
