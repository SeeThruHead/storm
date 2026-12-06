import { Schema } from "effect"
import { Mapping, Processes } from "./Definition.ts"

const knownProcesses = {
  fallback: "pm-preset",
  known: {
    "pm-preset": {
      name: "pm-preset",
      display: "PM preset",
      roles: ["PM", "lead", "worker"],
      chat: "PM",
      board: ["prs", "who", "queue"],
      who: "Who has what"
    },
    "lead-workers": {
      name: "lead-workers",
      display: "lead and workers",
      roles: ["lead", "worker"],
      chat: "lead",
      board: ["who", "queue"],
      who: "Who has what"
    },
    "chat-per-worktree": {
      name: "chat-per-worktree",
      display: "a chat per worktree",
      roles: ["worktree"],
      chat: "worktree",
      board: ["prs", "who"],
      who: "Worktrees"
    }
  }
}

const slicesOnly = {
  name: "Slices only",
  rules: [
    { when: { level: "slice" }, place: { sidebar: { as: "entry", rollup: "running" } } },
    {
      when: { under: "slice", kind: ["Agent", "Pool"] },
      place: { sidebar: { as: "rollup" }, strip: { as: "card", size: "short" } }
    },
    { when: { kind: ["Queue", "Machine", "Schedule"] }, place: { sidebar: { as: "hidden" }, strip: { as: "board" } } },
    { when: { kind: ["Human"] }, place: { sidebar: { as: "hidden" } } },
    { when: { kind: ["Terminal"] }, place: { sidebar: { as: "hidden" }, strip: { as: "attached" } } },
    { when: { kind: ["Window"] }, place: { sidebar: { as: "hidden" }, strip: { as: "hidden" } } },
    { when: { kind: ["Channel"] }, place: { sidebar: { as: "hidden" }, strip: { as: "board" } } }
  ]
}

export const processes: Processes = Schema.decodeUnknownSync(Processes)(knownProcesses)

export const mapping: Mapping = Schema.decodeUnknownSync(Mapping)(slicesOnly)
