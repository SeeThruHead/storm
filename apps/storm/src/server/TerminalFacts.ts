import { FactId, NodeName, TerminalId, generateId } from "@storm/kernel/Ids.ts"
import { FactKind } from "@storm/primitives/Fact.ts"
import { FactLog, appendSurely } from "@storm/primitives/FactLog.ts"
import type { TerminalStartFailed } from "@storm/sessions/Terminal.ts"
import { Terminals } from "@storm/sessions/Terminals.ts"
import type { StartRequest } from "@storm/sessions/Terminals.ts"
import { DateTime, Effect, Layer, Option, Schema } from "effect"
import { SecureRandom } from "effect/crypto"

export const terminalStarted = FactKind.make("terminal.started")
export const terminalStopped = FactKind.make("terminal.stopped")
export const terminalStartFailed = FactKind.make("terminal.start-failed")

export const TerminalFact = Schema.Struct({ terminal: TerminalId, owner: NodeName, title: Schema.String })

export type TerminalFact = typeof TerminalFact.Type

export const TerminalStartFailure = Schema.Struct({ ...TerminalFact.fields, reason: Schema.String })

const encode = Schema.encodeEffect(Schema.toCodecJson(TerminalFact))

const encodeFailure = Schema.encodeEffect(Schema.toCodecJson(TerminalStartFailure))

const plannedTitle = (request: StartRequest): string => request.title ?? (request.command ?? ["shell"]).join(" ")

export const over = <E, R>(base: Layer.Layer<Terminals, E, R>) =>
  Layer.effect(
    Terminals,
    Effect.gen(function* () {
      const terminals = yield* Terminals
      const log = yield* FactLog
      const random = yield* SecureRandom.SecureRandom
      const newId = generateId(FactId).pipe(Effect.provideService(SecureRandom.SecureRandom, random))
      const newTerminalId = generateId(TerminalId).pipe(Effect.provideService(SecureRandom.SecureRandom, random))

      const record = Effect.fn("TerminalFacts.record")(function* (kind: FactKind, fact: TerminalFact) {
        const id = yield* newId
        const at = yield* DateTime.now
        const data = yield* encode(fact).pipe(Effect.orDie)
        yield* appendSurely(log, [{ id, at, kind, data }])
      })

      const startFailed = Effect.fnUntraced(function* (fact: TerminalFact, failure: TerminalStartFailed) {
        const id = yield* newId
        const at = yield* DateTime.now
        const data = yield* encodeFailure({ ...fact, reason: failure.message }).pipe(Effect.orDie)
        yield* appendSurely(log, [{ id, at, kind: terminalStartFailed, data }])

        return yield* failure
      })

      const known = (id: TerminalId) =>
        Effect.map(terminals.list(Option.none()), (all) => Option.fromNullishOr(all.find((one) => one.id === id)))

      const start = Effect.fn("TerminalFacts.start")(function* (request: StartRequest) {
        const terminal = request.id ?? (yield* newTerminalId)
        const fact: TerminalFact = { terminal, owner: request.owner, title: plannedTitle(request) }
        yield* record(terminalStarted, fact)

        return yield* terminals
          .start({ ...request, id: terminal })
          .pipe(Effect.catchTag("TerminalStartFailed", (failure) => startFailed(fact, failure)))
      })

      const stop = Effect.fn("TerminalFacts.stop")(function* (id: TerminalId) {
        const before = yield* known(id)

        if (Option.isNone(before)) return yield* terminals.stop(id)
        const { owner, title } = before.value
        yield* record(terminalStopped, { terminal: id, owner, title })
        yield* terminals.stop(id)
      })

      return Terminals.of({ ...terminals, start, stop })
    })
  ).pipe(Layer.provide(base))
