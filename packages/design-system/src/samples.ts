import type { Face } from "./components/Avatar.tsx"
import type { KeyGroup } from "./components/KeyPopup.tsx"

export const faces = {
  stormLead: { _tag: "Sprite", sprite: "guts", who: "storm-lead" },
  stormPm: { _tag: "Sprite", sprite: "cut", who: "storm-pm" },
  stormSlice: { _tag: "Sprite", sprite: "flash", who: "Storm" },
  worker: { _tag: "Sprite", sprite: "ice", who: "storm-worker-1" },
  homelab: { _tag: "Sprite", sprite: "porygon", who: "Homelab" },
  media: { _tag: "Sprite", sprite: "mario", who: "Media" },
  unknown: { _tag: "Initials", initials: "CR", who: "wt-checkout-retry" },
  shane: { _tag: "Me" },
  person: { _tag: "Person", initials: "AK", who: "Alex Kim" }
} as const satisfies Readonly<Record<string, Face>>

const keys = (rows: ReadonlyArray<readonly [string, string]>) =>
  rows.map(([shown, label]) => ({ press: shown.split(/[ -]/)[0] ?? shown, keys: shown, label }))

export const ctrlAKeys: ReadonlyArray<KeyGroup> = [
  {
    name: "Sidebar",
    keys: keys([
      ["s", "next in the sidebar"],
      ["1-9", "entry 1 to 9"],
      ["n p", "agent after, before"],
      ["0", "the leader's chat"]
    ])
  },
  { name: "Chat", keys: keys([["[ ]", "your prompt before, after"]]) },
  {
    name: "Pages",
    keys: keys([
      ["I", "inbox"],
      ["E", "all of the timeline"],
      ["G", "graph"],
      [",", "settings"],
      ["/", "search"]
    ])
  },
  {
    name: "Widgets",
    keys: keys([
      ["l", "light or dark"],
      ["L", "next layout"],
      ["P", "performance numbers"]
    ])
  },
  {
    name: "Panes",
    keys: keys([
      ["%", "split into a shell"],
      ["x", "close the pane"],
      ["t", "the agent's terminals"]
    ])
  }
]

export const kindChoices = [
  { value: "all", label: "All" },
  { value: "messages", label: "Messages" },
  { value: "tools", label: "Tool calls" },
  { value: "prs", label: "Pull requests" }
] as const
