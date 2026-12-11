import { InputWriter, TerminalId, generateId } from "@storm/kernel/Ids.ts"
import { AttachTerminal, ResizeTerminal, WriteTerminal } from "@storm/sessions/TerminalActions.ts"
import { TerminalChunk } from "@storm/sessions/Terminal.ts"
import * as Typing from "@storm/sessions/Typing.ts"
import { Screens } from "@storm/terminal/Screen.ts"
import type { Screen } from "@storm/terminal/Screen.ts"
import { Effect, Predicate, Schema, Stream } from "effect"
import { SecureRandom } from "effect/crypto"
import { Component, Mount } from "effect/ui"
import { Html } from "effect/ui/html"
import { pickPane, refreshTerminalList } from "../shell/Commands.ts"
import { Placed, register, withOptions } from "../shell/Component.ts"
import { LiveRead } from "../shell/Live.ts"
import type { LiveState } from "../shell/Live.ts"
import { reconnecting } from "../shell/Reconnect.ts"
import { Asking, ask, ran } from "../shell/Run.ts"
import { StormApi } from "../shell/StormApi.ts"

const Options = Schema.Struct({ terminal: TerminalId })

const encoder = new TextEncoder()

const fullReset = encoder.encode("\u001bc")

const isDisconnected = (error: object): boolean => Predicate.isTagged(error, "RpcClientError")

const shown = (chunk: TerminalChunk): Uint8Array =>
  TerminalChunk.isAnyOf(["Exited"])(chunk) ? encoder.encode(`\r\n[exited with code ${chunk.code}]\r\n`) : chunk.bytes

const warned =
  (what: string) =>
  <A, E, R>(work: Effect.Effect<A, E, R>) =>
    work.pipe(
      Effect.tapCause((cause) => Effect.logWarning(what, cause)),
      Effect.ignore
    )

const titleOf = (state: LiveState, id: TerminalId): string =>
  state.terminals.find((terminal) => terminal.id === id)?.title ?? "terminal"

const wired = Effect.fnUntraced(function* (id: TerminalId, screen: Screen) {
  const { call } = yield* StormApi

  const attached = Effect.andThen(
    screen.write(fullReset),
    call(AttachTerminal._tag, { id }).pipe(Stream.runForEach((chunk) => screen.write(shown(chunk))))
  )

  yield* attached.pipe(
    Effect.tapCause((cause) => Effect.logWarning(`Lost terminal ${id}, attaching again`, cause)),
    Effect.retry({ schedule: reconnecting, while: isDisconnected }),
    Effect.andThen(refreshTerminalList.run({})),
    warned(`Lost terminal ${id}`),
    Effect.forkScoped
  )
  const writer = yield* generateId(InputWriter).pipe(Effect.provide(SecureRandom.layerWebCrypto))
  yield* Typing.sentInOrder({
    writer,
    typed: screen.typed,
    write: (bytes, order) => call(WriteTerminal._tag, { id, bytes, order }),
    retrying: reconnecting
  }).pipe(warned(`Could not type into ${id}`), Effect.forkScoped)
  yield* screen.sizes.pipe(
    Stream.changesWith((before, after) => before.cols === after.cols && before.rows === after.rows),
    Stream.runForEach((size) => warned(`Could not resize ${id}`)(call(ResizeTerminal._tag, { id, size }))),
    Effect.forkScoped
  )
  yield* screen.focus
})

const TerminalHost = Mount.make("TerminalHost", { args: Options.fields }, (node: HTMLElement, { terminal }) =>
  Effect.flatMap(Effect.service(Screens), (screens) => screens.open(node)).pipe(
    Effect.flatMap((screen) => wired(terminal, screen)),
    Effect.as(Component.noop)
  )
)

export const TerminalPane = Html.component({
  name: "TerminalPane",
  props: Placed,
  model: Schema.Null,
  message: Asking,
  reads: { live: LiveRead }
}).make({
  init: () => null,
  update: { Asked: ($, request) => $.run(ran(request)) },
  view: (h) =>
    withOptions(h, { name: "storm/terminal", options: Options, given: h.props.options }, ({ terminal }) =>
      h.section
        .class("terminal-pane")
        .attr("aria-label", titleOf(h.reads.live, terminal))
        .on("focusin", ask(pickPane, { pane: terminal }))
        .children(
          h.h3.class("pane-title").children(titleOf(h.reads.live, terminal)),
          h.div.class("terminal-host").onMount(TerminalHost({ terminal }))
        )
    )
})

export const terminalPane = register("storm/terminal", TerminalPane)
