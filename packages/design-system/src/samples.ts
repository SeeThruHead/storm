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
    name: "Slices",
    keys: keys([
      ["s", "next slice"],
      ["1-9", "slice 1 to 9"],
      ["n p", "agent after, before"],
      ["0", "the slice's chat"]
    ])
  },
  {
    name: "Views",
    keys: keys([
      ["t", "board"],
      ["r", "room"],
      ["d", "docs"],
      ["T", "timeline here"]
    ])
  },
  {
    name: "Pages",
    keys: keys([
      ["I", "inbox"],
      ["E", "all of the timeline"],
      ["G", "team graph"],
      [",", "settings"],
      ["/", "search"]
    ])
  },
  {
    name: "Chat",
    keys: keys([
      ["c", "composer"],
      ["m", "dictate"],
      ["q", "answer"],
      ["e", "tool cards"],
      ["f", "lead messages"],
      ["[ ]", "your prompts"],
      ["h", "past sessions"]
    ])
  },
  {
    name: "Panes",
    keys: keys([
      ["%", "split"],
      ["x", "close terminal"],
      ["o", "chat or terminal"]
    ])
  },
  {
    name: "Widgets",
    keys: keys([
      ["j", "team cards"],
      ["b", "side panel"],
      ["u", "queue"],
      ["w", "PR lifecycle"],
      ["l", "light or dark"],
      ["?", "all keys"]
    ])
  }
]

export const kindChoices = [
  { value: "all", label: "All" },
  { value: "messages", label: "Messages" },
  { value: "tools", label: "Tool calls" },
  { value: "prs", label: "Pull requests" }
] as const
