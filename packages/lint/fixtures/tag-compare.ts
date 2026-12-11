import { Data } from "effect"
type Light = Data.TaggedEnum<{ On: {}; Off: {} }>
export const isOn = (light: Light): boolean => light._tag === "On"
