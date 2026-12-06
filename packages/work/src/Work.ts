import type { BoardId, CommentId, SavedViewId, TicketKey } from "@storm/kernel/Ids.ts"
import { Context } from "effect"
import type { Effect, Option, Stream } from "effect"
import type {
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

export class Work extends Context.Service<
  Work,
  {
    readonly boards: Effect.Effect<ReadonlyArray<Board>>
    readonly tickets: (
      board: BoardId,
      view: Option.Option<SavedViewId>
    ) => Effect.Effect<ReadonlyArray<Ticket>, BoardNotFound | ViewNotFound>
    readonly boardLive: (board: BoardId) => Stream.Stream<ReadonlyArray<Ticket>, BoardNotFound>
    readonly ticket: (key: TicketKey) => Effect.Effect<TicketDetail, TicketNotFound>
    readonly move: (key: TicketKey, status: Status) => Effect.Effect<Ticket, TicketNotFound>
    readonly comment: (
      key: TicketKey,
      text: string,
      replyTo: Option.Option<CommentId>
    ) => Effect.Effect<Comment, TicketNotFound>
    readonly savedViews: Effect.Effect<ReadonlyArray<SavedView>>
  }
>()("@storm/work/Work") {}
