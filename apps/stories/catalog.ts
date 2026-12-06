export const stories = [
  { path: "/avatar", title: "Avatar" },
  { path: "/panel", title: "Panel" },
  { path: "/key-popup", title: "Key popup" }
] as const

export type StoryPath = (typeof stories)[number]["path"]

export const themeNames = ["dark", "light"] as const
