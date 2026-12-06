import { TerminalId } from "@storm/kernel/Ids.ts"
import { AttachTerminal, ResizeTerminal, WriteTerminal } from "@storm/sessions/TerminalActions.ts"
import type { TerminalChunk } from "@storm/sessions/Terminal.ts"
import type { Screen } from "@storm/terminal/Screen.ts"
import { Effect, Schema, Stream } from "effect"
import { Handle, compose, withEffectProps, withProps } from "spar"
import { pickPane, refreshTerminalList } from "../shell/Commands.ts"
import { define, noEvents } from "../shell/Component.ts"
import type { LiveState } from "../shell/Live.ts"
import { reconnecting } from "../shell/Reconnect.ts"
import { Sdk } from "../shell/Sdk.ts"

const Options = Schema.Struct({ terminal: TerminalId })

const encoder = new TextEncoder()

const fullReset = encoder.encode("\u001bc")

const isDisconnected = (error: { readonly _tag: string }): boolean => error._tag === "RpcClientError"

const shown = (chunk: TerminalChunk): Uint8Array =>
  chunk._tag === "Exited" ? encoder.encode(`\r\n[exited with code ${chunk.code}]\r\n`) : chunk.bytes

const warned =
  (what: string) =>
  <A, E, R>(work: Effect.Effect<A, E, R>) =>
    work.pipe(
      Effect.tapCause((cause) => Effect.logWarning(what, cause)),
      Effect.ignore
    )

const titleOf =
  (id: TerminalId) =>
  (state: LiveState): string =>
    state.terminals.find((terminal) => terminal.id === id)?.title ?? "terminal"

const wired = Effect.fnUntraced(function* (sdk: typeof Sdk.Service, id: TerminalId, screen: Screen) {
  const { call } = sdk.actions

  const attached = Effect.andThen(
    screen.write(fullReset),
    call(AttachTerminal, { id }).pipe(Stream.runForEach((chunk) => screen.write(shown(chunk))))
  )

  yield* attached.pipe(
    Effect.tapCause((cause) => Effect.logWarning(`Lost terminal ${id}, attaching again`, cause)),
    Effect.retry({ schedule: reconnecting, while: isDisconnected }),
    Effect.andThen(sdk.commands.run(refreshTerminalList, {})),
    warned(`Lost terminal ${id}`),
    Effect.forkScoped
  )
  yield* screen.typed.pipe(
    Stream.runForEach((bytes) => warned(`Could not type into ${id}`)(call(WriteTerminal, { id, bytes }))),
    Effect.forkScoped
  )
  yield* screen.sizes.pipe(
    Stream.changesWith((before, after) => before.cols === after.cols && before.rows === after.rows),
    Stream.runForEach((size) => warned(`Could not resize ${id}`)(call(ResizeTerminal, { id, size }))),
    Effect.forkScoped
  )
  yield* screen.focus
})

export const TerminalPane = define({
  name: "storm/terminal",
  options: Options,
  publishes: noEvents,
  view: compose(
    withProps({ options: Options }),
    withEffectProps(
      Effect.fnUntraced(function* (props: { readonly options: typeof Options.Type }) {
        const sdk = yield* Sdk
        const id = props.options.terminal
        const host = yield* Handle.make

        yield* Handle.whileAttached(host, (node) =>
          node instanceof HTMLElement
            ? Effect.flatMap(sdk.screens.open(node), (screen) => wired(sdk, id, screen))
            : Effect.void
        )

        return {
          host,
          title: sdk.live.select(titleOf(id)),
          onFocusin: sdk.commands.run(pickPane, { pane: id })
        }
      })
    )
  )((props) => (
    <section class="terminal-pane" aria-label={props.title} onFocusin={props.onFocusin}>
      <h3 class="pane-title">{props.title}</h3>
      <div class="terminal-host" ref={props.host} />
    </section>
  ))
})
