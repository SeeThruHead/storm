import * as Action from "@storm/framework/Action.ts"
import { Schema } from "effect"
import { Entity } from "effect/cluster"
import { NodeName } from "@storm/kernel/Ids.ts"
import { Message, Undelivered, deliveryKey } from "./NodeKind.ts"
import { QueueItem } from "./Queue.ts"

export const Deliver = Action.keyedMailbox("Deliver", {
  description:
    "Put a message in a node's persisted mailbox, once per message id; the node handles its mailbox one message at a time.",
  payload: Message.fields,
  key: deliveryKey
})

export const Wake = Action.command("Wake", {
  description: "Start a node if it is not running yet.",
  payload: Schema.Void,
  success: Schema.Void,
  error: Schema.Never
})

export const Take = Action.command("Take", {
  description: "Claim the next item in a queue node; each item is handed to one taker.",
  payload: Schema.Struct({ by: NodeName }),
  success: Schema.Option(QueueItem),
  error: Undelivered
})

export const GraphNode = Entity.make("GraphNode", [Deliver, Wake, Take])
