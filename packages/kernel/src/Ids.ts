import { Effect, Schema } from "effect"
import { SecureRandom } from "effect/crypto"

export const Uuid7 = Schema.String.check(Schema.isUUID(7))

export const ActorId = Uuid7.pipe(Schema.brand("ActorId"))

export type ActorId = typeof ActorId.Type

export const TicketId = Uuid7.pipe(Schema.brand("TicketId"))

export type TicketId = typeof TicketId.Type

export const CommentId = Uuid7.pipe(Schema.brand("CommentId"))

export type CommentId = typeof CommentId.Type

export const EventId = Uuid7.pipe(Schema.brand("EventId"))

export type EventId = typeof EventId.Type

export const MarkId = Uuid7.pipe(Schema.brand("MarkId"))

export type MarkId = typeof MarkId.Type

export const BoardId = Uuid7.pipe(Schema.brand("BoardId"))

export type BoardId = typeof BoardId.Type

export const SavedViewId = Uuid7.pipe(Schema.brand("SavedViewId"))

export type SavedViewId = typeof SavedViewId.Type

export const RoomId = Uuid7.pipe(Schema.brand("RoomId"))

export type RoomId = typeof RoomId.Type

export const PostId = Uuid7.pipe(Schema.brand("PostId"))

export type PostId = typeof PostId.Type

export const DocSpaceId = Uuid7.pipe(Schema.brand("DocSpaceId"))

export type DocSpaceId = typeof DocSpaceId.Type

export const DocId = Uuid7.pipe(Schema.brand("DocId"))

export type DocId = typeof DocId.Type

export const SessionId = Uuid7.pipe(Schema.brand("SessionId"))

export type SessionId = typeof SessionId.Type

export const TerminalId = Uuid7.pipe(Schema.brand("TerminalId"))

export type TerminalId = typeof TerminalId.Type

export const InputWriter = Uuid7.pipe(Schema.brand("InputWriter"))

export type InputWriter = typeof InputWriter.Type

export const HolderGeneration = Uuid7.pipe(Schema.brand("HolderGeneration"))

export type HolderGeneration = typeof HolderGeneration.Type

export const EntryId = Uuid7.pipe(Schema.brand("EntryId"))

export type EntryId = typeof EntryId.Type

export const FactId = Uuid7.pipe(Schema.brand("FactId"))

export type FactId = typeof FactId.Type

export const InboxItemId = Uuid7.pipe(Schema.brand("InboxItemId"))

export type InboxItemId = typeof InboxItemId.Type

export const MessageId = Uuid7.pipe(Schema.brand("MessageId"))

export type MessageId = typeof MessageId.Type

export const ActionKey = Uuid7.pipe(Schema.brand("ActionKey"))

export type ActionKey = typeof ActionKey.Type

const Slug = Schema.String.check(Schema.isPattern(/^[a-z][a-z0-9-]*$/))

export const NodeName = Slug.pipe(Schema.brand("NodeName"))

export type NodeName = typeof NodeName.Type

export const MachineName = Slug.pipe(Schema.brand("MachineName"))

export type MachineName = typeof MachineName.Type

export const RepoName = Slug.pipe(Schema.brand("RepoName"))

export type RepoName = typeof RepoName.Type

export const DocSlug = Slug.pipe(Schema.brand("DocSlug"))

export type DocSlug = typeof DocSlug.Type

export const PersonHandle = Slug.pipe(Schema.brand("PersonHandle"))

export type PersonHandle = typeof PersonHandle.Type

export const TicketKey = Schema.String.check(Schema.isPattern(/^[A-Z][A-Z0-9]*-[1-9][0-9]*$/)).pipe(
  Schema.brand("TicketKey")
)

export type TicketKey = typeof TicketKey.Type

export const generateId = Effect.fn("Ids.generateId")(function* <A>(id: Schema.Codec<A, string>) {
  const random = yield* SecureRandom.SecureRandom
  const uuid = yield* random.uuidV7()

  return yield* Schema.decodeEffect(id)(uuid).pipe(Effect.orDie)
})
