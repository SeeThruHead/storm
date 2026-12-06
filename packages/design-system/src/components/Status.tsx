import { Schema } from "effect"
import { Props } from "spar"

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

export const StatusDot = Props.view({ state: AgentState })(({ state }) => (
  <span class={`dot st-${state}`}>
    <span class="visually-hidden">{spoken[state]}</span>
  </span>
))
