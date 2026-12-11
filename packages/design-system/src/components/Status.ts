import { Schema } from "effect"
import type { Html } from "effect/ui/html"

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

export const StatusDot = <M>(h: Html.H<M>, { state }: { readonly state: AgentState }) =>
  h.span.class(`dot st-${state}`).children(h.span.class("visually-hidden").children(spoken[state]))
