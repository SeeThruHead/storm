import { Schema } from "effect"
import { Props } from "spar"
import { Content } from "../content.ts"
import { AgentState, StatusDot } from "./Status.tsx"

export const SliceEntry = Props.view({ current: Schema.Boolean, onSelect: Props.Action, children: Content })(
  ({ current, onSelect, children }) => (
    <button type="button" class="slice" aria-current={String(current)} onClick={onSelect}>
      {children}
    </button>
  )
)

export const SliceTop = Props.view({ name: Schema.String, children: Schema.optional(Content) })(
  ({ name, children }) => (
    <span class="sl-top">
      <span class="sl-name">{name}</span>
      {children ?? []}
    </span>
  )
)

export const SliceNew = () => <span class="sl-new">new</span>

export const SliceHeads = Props.view({ children: Content })(({ children }) => <span class="sl-heads">{children}</span>)

export const SliceHead = Props.view({ running: Schema.Boolean, children: Content })(({ running, children }) => (
  <span data-running={String(running)}>{children}</span>
))

export const SliceRoll = Props.view({ state: AgentState, children: Content })(({ state, children }) => (
  <span class="sl-roll">
    <StatusDot state={state} />
    {children}
  </span>
))

export const SliceNow = Props.view({ children: Content })(({ children }) => <span class="sl-now">{children}</span>)
