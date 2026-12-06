import * as Action from "@storm/framework/Action.ts"
import { Identified } from "@storm/framework/Identity.ts"
import { NodeName } from "@storm/kernel/Ids.ts"
import { Schema } from "effect"
import { Preferences, PreferencesRefused, PreferencesUnsaved } from "./Preference.ts"

export const WatchPreferences = Action.stream("WatchPreferences", {
  description:
    "The caller's own settings (theme, motion, widgets) now and each time they change, on any device. A person named other than the caller sees none.",
  payload: Schema.Struct({ person: Schema.optionalKey(NodeName) }),
  success: Preferences,
  error: Schema.Never
})

export const SetPreferences = Action.command("SetPreferences", {
  description:
    "Replace the caller's own settings. They follow the person to every device. Naming someone other than the caller is refused.",
  payload: Schema.Struct({ person: Schema.optionalKey(NodeName), preferences: Preferences }),
  success: Preferences,
  error: Schema.Union([PreferencesUnsaved, PreferencesRefused])
})

export const IdentityActions = Action.group(WatchPreferences, SetPreferences).middleware(Identified)
