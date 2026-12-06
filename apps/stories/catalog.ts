export const stories = [
  { path: "/avatar", title: "Avatar" },
  { path: "/sidebar-entry", title: "Sidebar entry" },
  { path: "/team-card", title: "Team card" },
  { path: "/chips", title: "Chips" },
  { path: "/panel", title: "Panel" },
  { path: "/dialog", title: "Dialog" },
  { path: "/scrollbar", title: "Scrollbar" },
  { path: "/key-popup", title: "Key popup" },
  { path: "/message-blocks", title: "Message blocks" },
  { path: "/message-rail", title: "Message rail" },
  { path: "/status-dot", title: "Status dot" }
] as const

export type StoryPath = (typeof stories)[number]["path"]

export const themeNames = ["dark", "light"] as const
