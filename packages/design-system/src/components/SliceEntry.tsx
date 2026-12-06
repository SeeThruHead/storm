import { Schema } from "effect"
import { Props, View } from "spar"
import { Content } from "../content.ts"
import { AgentState, StatusDot } from "./Status.tsx"

export const SliceEntry = View.make(
  "SliceEntry",
  { current: Schema.Boolean, onSelect: Props.Action, children: Content },
  ({ current, onSelect, children }) => (
    <button type="button" class="slice" aria-current={String(current)} onClick={onSelect}>
      {children}
    </button>
  )
)

export const SliceTop = View.make(
  "SliceTop",
  { name: Schema.String, children: Schema.optional(Content) },
  ({ name, children }) => (
    <span class="sl-top">
      <span class="sl-name">{name}</span>
      {children ?? []}
    </span>
  )
)

export const SliceNew = View.make("SliceNew", {}, () => <span class="sl-new">new</span>)

export const SliceHeads = View.make("SliceHeads", { children: Content }, ({ children }) => (
  <span class="sl-heads">{children}</span>
))

export const SliceHead = View.make(
  "SliceHead",
  { running: Schema.Boolean, children: Content },
  ({ running, children }) => <span data-running={String(running)}>{children}</span>
)

export const SliceRoll = View.make("SliceRoll", { state: AgentState, children: Content }, ({ state, children }) => (
  <span class="sl-roll">
    <StatusDot state={state} />
    {children}
  </span>
))

export const SliceNow = View.make("SliceNow", { children: Content }, ({ children }) => (
  <span class="sl-now">{children}</span>
))
