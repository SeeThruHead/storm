import * as Action from "@storm/framework/Action.ts"
import { BoardId, CommentId, SavedViewId, TicketKey } from "@storm/kernel/Ids.ts"
import { Schema } from "effect"
import {
  Board,
  BoardNotFound,
  Comment,
  SavedView,
  Status,
  Ticket,
  TicketDetail,
  TicketNotFound,
  ViewNotFound
} from "./Ticket.ts"

export const ListBoards = Action.query("ListBoards", {
  description: "Every board: its slice, the store it syncs with and that sync's state, its repos and statuses.",
  payload: Schema.Void,
  success: Schema.Array(Board),
  error: Schema.Never
})

export const ListTickets = Action.query("ListTickets", {
  description: "A board's tickets, optionally through one of the saved views.",
  payload: Schema.Struct({ board: BoardId, view: Schema.optionalKey(SavedViewId) }),
  success: Schema.Array(Ticket),
  error: Schema.Union([BoardNotFound, ViewNotFound])
})

export const WatchBoard = Action.stream("WatchBoard", {
  description: "A board's tickets now, then again each time one is created, moved or changed.",
  payload: Schema.Struct({ board: BoardId }),
  success: Schema.Array(Ticket),
  error: BoardNotFound
})

export const GetTicket = Action.query("GetTicket", {
  description: "One ticket by its key, with its description and comments.",
  payload: Schema.Struct({ key: TicketKey }),
  success: TicketDetail,
  error: TicketNotFound
})

export const MoveTicket = Action.command("MoveTicket", {
  description: "Move a ticket to another status on its board.",
  payload: Schema.Struct({ key: TicketKey, status: Status }),
  success: Ticket,
  error: TicketNotFound
})

export const AddComment = Action.command("AddComment", {
  description: "Comment on a ticket as the viewer, or reply to one of its comments.",
  payload: Schema.Struct({ key: TicketKey, text: Schema.NonEmptyString, replyTo: Schema.optionalKey(CommentId) }),
  success: Comment,
  error: TicketNotFound
})

export const ListSavedViews = Action.query("ListSavedViews", {
  description: "The saved views a board can be seen through, shared or the viewer's own.",
  payload: Schema.Void,
  success: Schema.Array(SavedView),
  error: Schema.Never
})

export const WorkActions = Action.group(
  ListBoards,
  ListTickets,
  WatchBoard,
  GetTicket,
  MoveTicket,
  AddComment,
  ListSavedViews
)
