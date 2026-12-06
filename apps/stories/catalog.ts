export const stories = [
  { path: "/avatar", title: "Avatar" },
  { path: "/panel", title: "Panel" }
] as const

export type StoryPath = (typeof stories)[number]["path"]

export const themeNames = ["dark", "light"] as const
