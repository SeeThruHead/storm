import { FactId, NodeName, TerminalId, generateId } from "@storm/kernel/Ids.ts"
import { FactKind } from "@storm/primitives/Fact.ts"
import { FactLog } from "@storm/primitives/FactLog.ts"
import type { Terminal } from "@storm/sessions/Terminal.ts"
import { Terminals } from "@storm/sessions/Terminals.ts"
import { DateTime, Effect, Layer, Option, Schema } from "effect"
import { SecureRandom } from "effect/crypto"

export const terminalStarted = FactKind.make("terminal.started")
export const terminalStopped = FactKind.make("terminal.stopped")

export const TerminalFact = Schema.Struct({ terminal: TerminalId, owner: NodeName, title: Schema.String })

const encode = Schema.encodeEffect(Schema.toCodecJson(TerminalFact))

export const over = <E, R>(base: Layer.Layer<Terminals, E, R>) =>
  Layer.effect(
    Terminals,
    Effect.gen(function* () {
      const terminals = yield* Terminals
      const log = yield* FactLog
      const random = yield* SecureRandom.SecureRandom
      const newId = generateId(FactId).pipe(Effect.provideService(SecureRandom.SecureRandom, random))

      const record = Effect.fn("TerminalFacts.record")(function* (kind: FactKind, terminal: Terminal) {
        const id = yield* newId
        const at = yield* DateTime.now
        const data = yield* encode({ terminal: terminal.id, owner: terminal.owner, title: terminal.title })
        yield* log.append([{ id, at, kind, data }])
      })

      const recorded = (kind: FactKind, terminal: Terminal) =>
        record(kind, terminal).pipe(
          Effect.tapCause((cause) => Effect.logWarning(`The timeline missed ${kind}`, cause)),
          Effect.ignore
        )

      const known = (id: TerminalId) =>
        Effect.map(terminals.list(Option.none()), (all) => Option.fromNullishOr(all.find((one) => one.id === id)))

      return Terminals.of({
        ...terminals,
        start: (request) => Effect.tap(terminals.start(request), (terminal) => recorded(terminalStarted, terminal)),
        stop: Effect.fn("TerminalFacts.stop")(function* (id: TerminalId) {
          const before = yield* known(id)
          yield* terminals.stop(id)
          yield* Option.match(before, {
            onNone: () => Effect.void,
            onSome: (terminal) => recorded(terminalStopped, terminal)
          })
        })
      })
    })
  ).pipe(Layer.provide(base))
