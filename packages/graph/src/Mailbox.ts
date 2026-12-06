import * as Action from "@storm/framework/Action.ts"
import { Schema } from "effect"
import { Entity } from "effect/cluster"
import { Message } from "./NodeKind.ts"

export const Deliver = Action.mailbox("Deliver", {
  description: "Put a message in a node's persisted mailbox; the node handles its mailbox one message at a time.",
  payload: Message
})

export const Wake = Action.command("Wake", {
  description: "Start a node if it is not running yet.",
  payload: Schema.Void,
  success: Schema.Void,
  error: Schema.Never
})

export const GraphNode = Entity.make("GraphNode", [Deliver, Wake])
