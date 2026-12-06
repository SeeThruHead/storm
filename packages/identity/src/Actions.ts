import * as Action from "@storm/framework/Action.ts"
import { Identified } from "@storm/framework/Identity.ts"
import { NodeName } from "@storm/kernel/Ids.ts"
import { Schema } from "effect"
import { LoginCode, LoginRefused } from "./LoginCode.ts"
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

export const MintLoginCode = Action.command("MintLoginCode", {
  description:
    "Make a one-time code that logs one browser in as Storm's owner at /login?code=. It works once, within a minute. Only the owner may ask.",
  payload: Schema.Void,
  success: LoginCode,
  error: LoginRefused
})

export const RotateOwnerToken = Action.command("RotateOwnerToken", {
  description:
    "Replace the owner's token with a new one, which logs out every browser holding the old one. Only the owner may ask.",
  payload: Schema.Void,
  success: Schema.Void,
  error: LoginRefused
})

export const IdentityActions = Action.group(
  WatchPreferences,
  SetPreferences,
  MintLoginCode,
  RotateOwnerToken
).middleware(Identified)
