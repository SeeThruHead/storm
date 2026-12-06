import { Schema } from "effect"
import { View } from "spar"
import { Live, liveMap } from "../live.ts"

export const AgentState = Schema.Literals(["working", "churning", "starting", "asleep", "none", "unreachable"])

export type AgentState = typeof AgentState.Type

const spoken: Readonly<Record<AgentState, string>> = {
  working: "working",
  churning: "churning",
  starting: "starting",
  asleep: "asleep",
  none: "not started",
  unreachable: "unreachable"
}

export const StatusDot = View.make("StatusDot", { state: Live(AgentState) }, ({ state }) => (
  <span class={liveMap(state, (now) => `dot st-${now}`)}>
    <span class="visually-hidden">{liveMap(state, (now) => spoken[now])}</span>
  </span>
))
