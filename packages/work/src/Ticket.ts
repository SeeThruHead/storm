import { Actor } from "@storm/kernel/Actor.ts"
import { BoardId, CommentId, DocSlug, NodeName, RepoName, SavedViewId, TicketId, TicketKey } from "@storm/kernel/Ids.ts"
import { Schema } from "effect"

export const Status = Schema.Literals(["backlog", "todo", "doing", "review", "done"])
export type Status = typeof Status.Type

export const Priority = Schema.Literals(["urgent", "high", "medium", "low"])
export type Priority = typeof Priority.Type

export const TicketType = Schema.Literals(["feature", "bug", "chore", "task"])
export type TicketType = typeof TicketType.Type

export const Store = Schema.Literals(["storm", "tk", "linear", "jira"])

export const Sync = Schema.Struct({
  state: Schema.Literals(["ok", "pending", "local"]),
  note: Schema.String
})

export const Board = Schema.Struct({
  id: BoardId,
  slice: NodeName,
  name: Schema.NonEmptyString,
  store: Store,
  sync: Sync,
  repos: Schema.Array(RepoName),
  statuses: Schema.Array(Status)
})
export type Board = typeof Board.Type

export const Tag = Schema.NonEmptyString.pipe(Schema.brand("Tag"))
export type Tag = typeof Tag.Type

export const Ticket = Schema.Struct({
  id: TicketId,
  key: TicketKey,
  board: BoardId,
  title: Schema.NonEmptyString,
  repo: RepoName,
  status: Status,
  assignee: Schema.optionalKey(NodeName),
  reviewer: Schema.optionalKey(NodeName),
  pullRequests: Schema.Array(Schema.Int),
  doc: Schema.optionalKey(DocSlug),
  priority: Priority,
  type: TicketType,
  tags: Schema.Array(Tag),
  parent: Schema.optionalKey(TicketKey),
  blockedBy: Schema.Array(TicketKey),
  due: Schema.optionalKey(Schema.DateTimeUtc)
})
export type Ticket = typeof Ticket.Type

export const Reaction = Schema.Struct({
  emoji: Schema.NonEmptyString,
  count: Schema.Int.check(Schema.isGreaterThanOrEqualTo(1))
})

export const Comment = Schema.Struct({
  id: CommentId,
  ticket: TicketKey,
  author: Actor,
  at: Schema.DateTimeUtc,
  text: Schema.NonEmptyString,
  reactions: Schema.Array(Reaction),
  replyTo: Schema.optionalKey(CommentId)
})
export type Comment = typeof Comment.Type

export const TicketDetail = Schema.Struct({
  ticket: Ticket,
  description: Schema.String,
  comments: Schema.Array(Comment)
})
export type TicketDetail = typeof TicketDetail.Type

export const Filter = Schema.Union([
  Schema.TaggedStruct("Everything", {}),
  Schema.TaggedStruct("Ready", {}),
  Schema.TaggedStruct("Blocked", {}),
  Schema.TaggedStruct("Unassigned", {}),
  Schema.TaggedStruct("OfType", { type: TicketType }),
  Schema.TaggedStruct("AtLeast", { priority: Priority })
])
export type Filter = typeof Filter.Type

export const SavedView = Schema.Struct({
  id: SavedViewId,
  name: Schema.NonEmptyString,
  shared: Schema.Boolean,
  filter: Filter
})
export type SavedView = typeof SavedView.Type

export class BoardNotFound extends Schema.TaggedError<BoardNotFound, { readonly brand: unique symbol }>()(
  "BoardNotFound",
  { board: BoardId, message: Schema.String }
) {}

export class TicketNotFound extends Schema.TaggedError<TicketNotFound, { readonly brand: unique symbol }>()(
  "TicketNotFound",
  { key: TicketKey, message: Schema.String }
) {}

export class ViewNotFound extends Schema.TaggedError<ViewNotFound, { readonly brand: unique symbol }>()(
  "ViewNotFound",
  { view: SavedViewId, message: Schema.String }
) {}

const rank: Readonly<Record<Priority, number>> = { urgent: 0, high: 1, medium: 2, low: 3 }

const isOpenBlocker = (all: ReadonlyArray<Ticket>) => (key: TicketKey) =>
  all.some((other) => other.key === key && other.status !== "done")

export const isBlocked = (ticket: Ticket, all: ReadonlyArray<Ticket>): boolean =>
  ticket.status !== "done" && ticket.blockedBy.some(isOpenBlocker(all))

export const isReady = (ticket: Ticket, all: ReadonlyArray<Ticket>): boolean =>
  (ticket.status === "todo" || ticket.status === "backlog") && !ticket.blockedBy.some(isOpenBlocker(all))

const keeps = (filter: Filter, ticket: Ticket, all: ReadonlyArray<Ticket>): boolean => {
  switch (filter._tag) {
    case "Everything":
      return true
    case "Ready":
      return isReady(ticket, all)
    case "Blocked":
      return isBlocked(ticket, all)
    case "Unassigned":
      return ticket.assignee === undefined
    case "OfType":
      return ticket.type === filter.type
    case "AtLeast":
      return rank[ticket.priority] <= rank[filter.priority]
  }
}

export const applyFilter = (filter: Filter, all: ReadonlyArray<Ticket>): ReadonlyArray<Ticket> =>
  all.filter((ticket) => keeps(filter, ticket, all))
