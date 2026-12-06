import { Schema } from "effect"
import { Props } from "spar"
import { Content } from "../content.ts"
import { AgentState, StatusDot } from "./Status.tsx"

export const TeamCard = Props.view({ picked: Schema.Boolean, onPick: Props.Action, children: Content })(
  ({ picked, onPick, children }) => (
    <button type="button" class="card" aria-pressed={String(picked)} onClick={onPick}>
      {children}
    </button>
  )
)

export const CardTop = Props.view({ name: Schema.String, time: Schema.String })(({ name, time }) => (
  <span class="card-top">
    <span class="card-name">{name}</span>
    <span class="card-time">{time}</span>
  </span>
))

export const CardDoing = Props.view({ state: AgentState, children: Content })(({ state, children }) => (
  <span class="card-doing">
    <StatusDot state={state} />
    <span class="txt">{children}</span>
  </span>
))

export const CardWork = Props.view({ children: Content })(({ children }) => <span class="card-work">{children}</span>)

export const Machine = Props.view({ name: Schema.String, offline: Schema.Boolean })(({ name, offline }) => (
  <span class="mach" data-offline={String(offline)}>
    {name}
  </span>
))

export const StageTone = Schema.Literals(["moving", "failed", "merged"])

export const Stage = Props.view({ tone: StageTone, children: Content })(({ tone, children }) => (
  <span class="stage" data-tone={tone}>
    {children}
  </span>
))

export const Server = Props.view({ port: Schema.Int })(({ port }) => <span class="srv">{`:${port}`}</span>)

export const CardText = Props.view({ children: Content })(({ children }) => <span class="txt">{children}</span>)
