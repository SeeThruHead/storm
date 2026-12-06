import { Schema } from "effect"
import { Props, View } from "spar"
import { Content } from "../content.ts"
import { AgentState, StatusDot } from "./Status.tsx"

export const TeamCard = View.make(
  "TeamCard",
  { picked: Schema.Boolean, onPick: Props.Action, children: Content },
  ({ picked, onPick, children }) => (
    <button type="button" class="card" aria-pressed={String(picked)} onClick={onPick}>
      {children}
    </button>
  )
)

export const CardTop = View.make("CardTop", { name: Schema.String, time: Schema.String }, ({ name, time }) => (
  <span class="card-top">
    <span class="card-name">{name}</span>
    <span class="card-time">{time}</span>
  </span>
))

export const CardDoing = View.make("CardDoing", { state: AgentState, children: Content }, ({ state, children }) => (
  <span class="card-doing">
    <StatusDot state={state} />
    <span class="txt">{children}</span>
  </span>
))

export const CardWork = View.make("CardWork", { children: Content }, ({ children }) => (
  <span class="card-work">{children}</span>
))

export const Machine = View.make("Machine", { name: Schema.String, offline: Schema.Boolean }, ({ name, offline }) => (
  <span class="mach" data-offline={String(offline)}>
    {name}
  </span>
))

export const Stage = View.make(
  "Stage",
  { tone: Schema.Literals(["moving", "failed", "merged"]), children: Content },
  ({ tone, children }) => (
    <span class="stage" data-tone={tone}>
      {children}
    </span>
  )
)

export const Server = View.make("Server", { port: Schema.Int }, ({ port }) => <span class="srv">:{port}</span>)

export const CardText = View.make("CardText", { children: Content }, ({ children }) => (
  <span class="txt">{children}</span>
))
