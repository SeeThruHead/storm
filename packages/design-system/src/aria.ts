export type Flag = "true" | "false"

export const flag = (on: boolean): Flag => (on ? "true" : "false")

export const hiddenUnless = (shown: boolean): string | undefined => (shown ? undefined : "")
