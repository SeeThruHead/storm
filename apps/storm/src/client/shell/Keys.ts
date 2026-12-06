import type { KeyGroup } from "@storm/design-system/components/KeyPopup.tsx"
import { Effect } from "effect"
import type { Command } from "./Commands.ts"
import {
  closePane,
  nextScreen,
  nextSlice,
  openPage,
  openTimelineHere,
  pickAgent,
  showTerminals,
  sliceAt,
  splitPane,
  stepAgent,
  stepPrompt,
  toggleDevtools
} from "./Commands.ts"
import type { Live } from "./Live.ts"
import { togglePerformance, toggleTheme } from "./PreferencesCommands.ts"
import type { StormApi } from "./StormApi.ts"

export type Binding = {
  readonly group: string
  readonly shown: string
  readonly label: string
  readonly presses: ReadonlyArray<string>
  readonly run: (press: string) => Effect.Effect<void, never, Live | StormApi>
}

const bind =
  (group: string, shown: string, label: string, presses: ReadonlyArray<string>) =>
  <A, I>(command: Command<A, I>, args: (press: string) => NoInfer<A>): Binding => ({
    group,
    shown,
    label,
    presses,
    run: (press) => command.run(args(press))
  })

const direction = (press: string): -1 | 1 => (press === "n" ? 1 : -1)

const digits = ["1", "2", "3", "4", "5", "6", "7", "8", "9"]

export const bindings: ReadonlyArray<Binding> = [
  bind("Sidebar", "s", "next in the sidebar", ["s"])(nextSlice, () => ({})),
  bind("Sidebar", "1-9", "entry 1 to 9", digits)(sliceAt, (press) => ({ index: Number(press) - 1 })),
  bind("Sidebar", "n p", "agent after, before", ["n", "p"])(stepAgent, (press) => ({ by: direction(press) })),
  bind("Sidebar", "0", "the leader's chat", ["0"])(pickAgent, () => ({ agent: null })),
  bind("Chat", "[ ]", "your prompt before, after", ["[", "]"])(stepPrompt, (press) => ({
    by: press === "]" ? (1 as const) : (-1 as const)
  })),
  bind("Pages", "I", "inbox", ["I"])(openPage, () => ({ page: "inbox" as const })),
  bind("Pages", "E", "all of the timeline", ["E"])(openPage, () => ({ page: "timeline" as const })),
  bind("Pages", "T", "the timeline here", ["T"])(openTimelineHere, () => ({})),
  bind("Pages", "G", "graph", ["G"])(openPage, () => ({ page: "graph" as const })),
  bind("Pages", ",", "settings", [","])(openPage, () => ({ page: "settings" as const })),
  bind("Pages", "/", "search", ["/"])(openPage, () => ({ page: "search" as const })),
  bind("Widgets", "l", "light or dark", ["l"])(toggleTheme, () => ({})),
  bind("Widgets", "L", "next layout", ["L"])(nextScreen, () => ({})),
  bind("Widgets", "P", "performance numbers", ["P"])(togglePerformance, () => ({})),
  bind("Widgets", "D", "Spar's devtools", ["D"])(toggleDevtools, () => ({})),
  bind("Panes", "%", "split into a shell", ["%"])(splitPane, () => ({})),
  bind("Panes", "x", "close the pane", ["x"])(closePane, () => ({})),
  bind("Panes", "t", "the agent's terminals", ["t"])(showTerminals, () => ({}))
]

export const keyGroups = (all: ReadonlyArray<Binding>): ReadonlyArray<KeyGroup> =>
  [...new Set(all.map((binding) => binding.group))].map((name) => ({
    name,
    keys: all
      .filter((binding) => binding.group === name)
      .map((binding) => ({ press: binding.presses[0] ?? binding.shown, keys: binding.shown, label: binding.label }))
  }))

export const pressed = (all: ReadonlyArray<Binding>, press: string): Effect.Effect<boolean, never, Live | StormApi> => {
  const found = all.find((binding) => binding.presses.includes(press))
  if (found === undefined) return Effect.succeed(false)
  return Effect.as(found.run(press), true)
}
export const isPrefix = (event: KeyboardEvent): boolean => event.ctrlKey && event.key.toLowerCase() === "a"
