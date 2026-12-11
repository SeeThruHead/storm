import { EntryId, FactId, NodeName, generateId } from "@storm/kernel/Ids.ts"
import type { MessageId } from "@storm/kernel/Ids.ts"
import { FactKind } from "@storm/primitives/Fact.ts"
import type { StoredFact } from "@storm/primitives/Fact.ts"
import { FactLog } from "@storm/primitives/FactLog.ts"
import { ProjectionName } from "@storm/primitives/Projection.ts"
import * as Projection from "@storm/primitives/Projection.ts"
import {
  Array as Arr,
  Context,
  DateTime,
  Deferred,
  Effect,
  Layer,
  Option,
  type Redacted,
  Ref,
  Schema,
  Semaphore,
  Stream,
  SubscriptionRef
} from "effect"
import { SecureRandom } from "effect/crypto"
import { Answered, AskExpired, Question, SecretAsked, SecretStored } from "../Session.ts"

export const SecretName = Schema.String.check(Schema.isPattern(/^[a-z][a-z0-9_-]{0,63}$/)).pipe(
  Schema.brand("SecretName")
)

export type SecretName = typeof SecretName.Type

export class SecretNotStored extends Schema.TaggedError<SecretNotStored, { readonly brand: unique symbol }>()(
  "SecretNotStored",
  { message: Schema.String }
) {}

export class SecretStore extends Context.Service<
  SecretStore,
  {
    readonly path: (agent: NodeName, name: SecretName) => string
    readonly put: (agent: NodeName, name: SecretName, value: Redacted.Redacted) => Effect.Effect<void, SecretNotStored>
  }
>()("@storm/sessions/agent/SecretStore") {}

export class LetterUndelivered extends Schema.TaggedError<LetterUndelivered, { readonly brand: unique symbol }>()(
  "LetterUndelivered",
  { agent: NodeName, message: Schema.String }
) {}

export class Letters extends Context.Service<
  Letters,
  { readonly send: (agent: NodeName, text: string) => Effect.Effect<void, LetterUndelivered> }
>()("@storm/sessions/agent/Letters") {}

export class NotAsked extends Schema.TaggedError<NotAsked, { readonly brand: unique symbol }>()("NotAsked", {
  ask: EntryId,
  message: Schema.String
}) {}

export class AlreadySettled extends Schema.TaggedError<AlreadySettled, { readonly brand: unique symbol }>()(
  "AlreadySettled",
  { ask: EntryId, message: Schema.String }
) {}

export const AskEntry = Schema.Union([Question, Answered, SecretAsked, SecretStored, AskExpired]).pipe(
  Schema.toTaggedUnion("_tag")
)

export type AskEntry = typeof AskEntry.Type

type QuestionEntry = typeof Question.Type

type SecretEntry = typeof SecretAsked.Type

export const AskFact = Schema.Struct({ agent: NodeName, entry: AskEntry })

export const askFactKinds: Readonly<Record<AskEntry["_tag"], FactKind>> = {
  Question: FactKind.make("agent.question-asked"),
  Answered: FactKind.make("agent.question-answered"),
  SecretAsked: FactKind.make("agent.secret-asked"),
  SecretStored: FactKind.make("agent.secret-stored"),
  AskExpired: FactKind.make("agent.ask-expired")
}

const askKinds: ReadonlyArray<FactKind> = Object.values(askFactKinds)

const Asked = Schema.Record(NodeName, Schema.Array(AskEntry))

type Asked = typeof Asked.Type

const decodeFact = Schema.decodeUnknownOption(Schema.toCodecJson(AskFact))
const encodeFact = Schema.encodeEffect(Schema.toCodecJson(AskFact))
const readSecretName = Schema.decodeEffect(SecretName)

const adding = (asked: Asked, agent: NodeName, entry: AskEntry): Asked => ({
  ...asked,
  [agent]: [...(asked[agent] ?? []), entry]
})

const withFact = (asked: Asked, fact: StoredFact): Asked =>
  Option.match(decodeFact(fact.data), {
    onNone: () => asked,
    onSome: ({ agent, entry }) => adding(asked, agent, entry)
  })

export const projection = Projection.make({
  name: ProjectionName.make("agent-asks"),
  state: Schema.toCodecJson(Asked),
  initial: {},
  step: (asked: Asked, fact: StoredFact) => (askKinds.includes(fact.kind) ? withFact(asked, fact) : asked)
})

const settledAsk = (entry: AskEntry): Option.Option<EntryId> => {
  if (AskEntry.isAnyOf(["Answered"])(entry)) return Option.some(entry.question)

  if (AskEntry.isAnyOf(["SecretStored"])(entry)) return Option.some(entry.request)

  return Option.none()
}

const closedAsk = (entry: AskEntry): Option.Option<EntryId> =>
  AskEntry.isAnyOf(["AskExpired"])(entry) ? Option.some(entry.ask) : settledAsk(entry)

const isSettled = (entries: ReadonlyArray<AskEntry>, ask: EntryId): boolean =>
  entries.some((entry) => Option.contains(settledAsk(entry), ask))

const isAsking = (entry: AskEntry): entry is QuestionEntry | SecretEntry =>
  AskEntry.isAnyOf(["Question", "SecretAsked"])(entry)

export const stillOpen = (entries: ReadonlyArray<AskEntry>): ReadonlyArray<EntryId> =>
  entries
    .filter(isAsking)
    .map((entry) => entry.id)
    .filter((ask) => !entries.some((entry) => Option.contains(closedAsk(entry), ask)))

const questionIn = (entries: ReadonlyArray<AskEntry>, ask: EntryId) =>
  Arr.findFirst(entries, (entry): entry is QuestionEntry => AskEntry.isAnyOf(["Question"])(entry) && entry.id === ask)

const requestIn = (entries: ReadonlyArray<AskEntry>, ask: EntryId) =>
  Arr.findFirst(entries, (entry): entry is SecretEntry => AskEntry.isAnyOf(["SecretAsked"])(entry) && entry.id === ask)

export const lateAnswer = (question: string, answer: string): string =>
  `Shane answered the question you asked earlier, "${question}": ${answer}`

export const lateSecret = (name: string, path: string): string =>
  `Shane stored the secret you asked for earlier, ${name}. Read it from ${path}.`

const sendLate = (agent: NodeName, text: string) =>
  Effect.flatMap(Effect.service(Letters), (letters) => letters.send(agent, text))

const notAsked = (ask: EntryId) => new NotAsked({ ask, message: `Nothing was asked as ${ask}.` })

const settled = (ask: EntryId) => new AlreadySettled({ ask, message: `${ask} is already settled.` })

const newEntries = (agent: NodeName) => (seen: number, asked: Asked) => {
  const all = asked[agent] ?? []

  return [all.length, all.slice(seen)] as const
}

export class Asks extends Context.Service<
  Asks,
  {
    readonly ask: (agent: NodeName, question: string, options: ReadonlyArray<string>) => Effect.Effect<string>
    readonly askSecret: (agent: NodeName, name: SecretName, reason: string) => Effect.Effect<string>
    readonly answer: (
      agent: NodeName,
      ask: EntryId,
      answer: string
    ) => Effect.Effect<void, NotAsked | AlreadySettled | LetterUndelivered, Letters>
    readonly store: (
      agent: NodeName,
      ask: EntryId,
      value: Redacted.Redacted
    ) => Effect.Effect<void, NotAsked | AlreadySettled | SecretNotStored | LetterUndelivered, Letters>
    readonly answerWithLetter: (agent: NodeName, letter: MessageId, text: string) => Effect.Effect<boolean>
    readonly answeredBy: (agent: NodeName, letter: MessageId) => Effect.Effect<boolean>
    readonly entries: (agent: NodeName) => Stream.Stream<AskEntry>
    readonly soFar: (agent: NodeName) => Stream.Stream<ReadonlyArray<AskEntry>>
  }
>()("@storm/sessions/agent/Asks") {}

const openQuestions = (entries: ReadonlyArray<AskEntry>): ReadonlyArray<EntryId> => {
  const open = stillOpen(entries)

  return entries.flatMap((entry) =>
    AskEntry.isAnyOf(["Question"])(entry) && open.includes(entry.id) ? [entry.id] : []
  )
}

const isAnsweredBy = (entries: ReadonlyArray<AskEntry>, letter: MessageId): boolean =>
  entries.some((entry) => AskEntry.isAnyOf(["Answered"])(entry) && entry.letter === letter)

export const layer = Layer.effect(
  Asks,
  Effect.gen(function* () {
    const log = yield* FactLog
    const random = yield* SecureRandom.SecureRandom
    const secrets = yield* SecretStore
    const lock = yield* Semaphore.make(1)
    const waiting = yield* Ref.make<ReadonlyMap<EntryId, Deferred.Deferred<string>>>(new Map())

    const stamp = Effect.all({ id: generateId(EntryId), at: DateTime.now }).pipe(
      Effect.provideService(SecureRandom.SecureRandom, random)
    )

    const append = Effect.fnUntraced(
      function* (agent: NodeName, entry: AskEntry) {
        const id = yield* generateId(FactId)
        const data = yield* encodeFact({ agent, entry })

        yield* log.append([{ id, at: entry.at, kind: askFactKinds[entry._tag], data }])
      },
      Effect.provideService(SecureRandom.SecureRandom, random),
      Effect.orDie
    )

    const opened = yield* log.state(projection).pipe(Effect.orDie)

    const expiring = Object.entries(opened).flatMap(([agent, entries]) =>
      stillOpen(entries).map((ask) => ({ agent: NodeName.make(agent), ask }))
    )

    const expired = yield* Effect.forEach(expiring, ({ agent, ask }) =>
      stamp.pipe(
        Effect.map((made) => AskEntry.cases.AskExpired.make({ ...made, ask })),
        Effect.tap((entry) => append(agent, entry)),
        Effect.map((entry) => ({ agent, entry }))
      )
    )

    const asked = yield* SubscriptionRef.make(
      expired.reduce((all, { agent, entry }) => adding(all, agent, entry), opened)
    )

    const record = (agent: NodeName, entry: AskEntry) =>
      append(agent, entry).pipe(Effect.andThen(SubscriptionRef.update(asked, (all) => adding(all, agent, entry))))

    const entriesOf = (agent: NodeName) =>
      SubscriptionRef.get(asked).pipe(Effect.map((all): ReadonlyArray<AskEntry> => all[agent] ?? []))

    const waiterFor = (ask: EntryId) => Ref.get(waiting).pipe(Effect.map((all) => Option.fromNullishOr(all.get(ask))))

    const awaiting = (ask: EntryId, made: Deferred.Deferred<string>, recorded: Effect.Effect<void>) =>
      Ref.update(waiting, (all) => new Map([...all, [ask, made]])).pipe(
        Effect.andThen(recorded),
        Effect.andThen(Deferred.await(made)),
        Effect.ensuring(Ref.update(waiting, (all) => new Map([...all].filter(([held]) => held !== ask))))
      )

    const ask = Effect.fn("Asks.ask")(function* (agent: NodeName, question: string, options: ReadonlyArray<string>) {
      const made = yield* stamp
      const answered = yield* Deferred.make<string>()

      return yield* awaiting(
        made.id,
        answered,
        record(agent, AskEntry.cases.Question.make({ ...made, question, options }))
      )
    })

    const askSecret = Effect.fn("Asks.askSecret")(function* (agent: NodeName, name: SecretName, reason: string) {
      const made = yield* stamp
      const stored = yield* Deferred.make<string>()
      const path = secrets.path(agent, name)

      return yield* awaiting(
        made.id,
        stored,
        record(agent, AskEntry.cases.SecretAsked.make({ ...made, name, reason, path }))
      )
    })

    const answer = Effect.fn("Asks.answer")(function* (agent: NodeName, pending: EntryId, text: string) {
      const entries = yield* entriesOf(agent)

      const question = yield* Effect.fromOption(questionIn(entries, pending)).pipe(
        Effect.mapError(() => notAsked(pending))
      )

      if (isSettled(entries, pending)) return yield* settled(pending)
      const waiter = yield* waiterFor(pending)

      if (Option.isNone(waiter)) yield* sendLate(agent, lateAnswer(question.question, text))
      const made = yield* stamp

      yield* record(agent, AskEntry.cases.Answered.make({ ...made, question: pending, answer: text }))
      yield* Option.match(waiter, { onNone: () => Effect.void, onSome: (held) => Deferred.succeed(held, text) })
    }, lock.withPermits(1))

    const store = Effect.fn("Asks.store")(function* (agent: NodeName, pending: EntryId, value: Redacted.Redacted) {
      const entries = yield* entriesOf(agent)

      const request = yield* Effect.fromOption(requestIn(entries, pending)).pipe(
        Effect.mapError(() => notAsked(pending))
      )

      if (isSettled(entries, pending)) return yield* settled(pending)
      const name = yield* readSecretName(request.name).pipe(Effect.orDie)
      const waiter = yield* waiterFor(pending)

      yield* secrets.put(agent, name, value)

      if (Option.isNone(waiter)) yield* sendLate(agent, lateSecret(name, request.path))
      const made = yield* stamp

      yield* record(agent, AskEntry.cases.SecretStored.make({ ...made, request: pending }))
      yield* Option.match(waiter, {
        onNone: () => Effect.void,
        onSome: (held) => Deferred.succeed(held, request.path)
      })
    }, lock.withPermits(1))

    const heldQuestion = Effect.fnUntraced(function* (agent: NodeName) {
      const entries = yield* entriesOf(agent)
      const open = openQuestions(entries)

      const held = yield* Effect.forEach(open, (question) =>
        Effect.map(
          waiterFor(question),
          Option.map((waiter) => ({ question, waiter }))
        )
      )

      return Arr.getSomes(held).at(-1)
    })

    const answerWithLetter = Effect.fn("Asks.answerWithLetter")(function* (
      agent: NodeName,
      letter: MessageId,
      text: string
    ) {
      const held = yield* heldQuestion(agent)

      if (held === undefined) return false
      const made = yield* stamp

      yield* record(agent, AskEntry.cases.Answered.make({ ...made, question: held.question, answer: text, letter }))
      yield* Deferred.succeed(held.waiter, text)

      return true
    }, lock.withPermits(1))

    const answeredBy = (agent: NodeName, letter: MessageId) =>
      Effect.map(entriesOf(agent), (all) => isAnsweredBy(all, letter))

    const entries = (agent: NodeName) =>
      SubscriptionRef.changes(asked).pipe(Stream.mapAccum(() => 0, newEntries(agent)))

    const soFar = (agent: NodeName) =>
      SubscriptionRef.changes(asked).pipe(Stream.map((all): ReadonlyArray<AskEntry> => all[agent] ?? []))

    return Asks.of({ ask, askSecret, answer, store, answerWithLetter, answeredBy, entries, soFar })
  })
)

export const unanswered = Layer.succeed(
  Asks,
  Asks.of({
    ask: () => Effect.never,
    askSecret: () => Effect.never,
    answer: (_, pending) => Effect.fail(notAsked(pending)),
    store: (_, pending) => Effect.fail(notAsked(pending)),
    answerWithLetter: () => Effect.succeed(false),
    answeredBy: () => Effect.succeed(false),
    entries: () => Stream.empty,
    soFar: () => Stream.make([])
  })
)
