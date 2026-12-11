import { FitAddon } from "@xterm/addon-fit"
import { Terminal } from "@xterm/xterm"
import type { ITheme } from "@xterm/xterm"
import { Effect, Layer, Queue, Stream } from "effect"
import type { Look } from "./Look.ts"
import { Screens } from "./Screen.ts"
import type { ScreenSize } from "./Screen.ts"

const colourNames = [
  "black",
  "red",
  "green",
  "yellow",
  "blue",
  "magenta",
  "cyan",
  "white",
  "brightBlack",
  "brightRed",
  "brightGreen",
  "brightYellow",
  "brightBlue",
  "brightMagenta",
  "brightCyan",
  "brightWhite"
] as const

const themeOf = (look: Look): ITheme => ({
  background: look.background,
  foreground: look.foreground,
  cursor: look.cursor,
  selectionBackground: look.selectionBackground,
  selectionForeground: look.selectionForeground,
  ...Object.fromEntries(colourNames.map((name, index) => [name, look.palette[index]]))
})

const encoder = new TextEncoder()

const binary = (text: string): Uint8Array => Uint8Array.from(text, (char) => char.charCodeAt(0) & 0xff)

type Disposable = { readonly dispose: () => void }

const listening = <A>(subscribe: (emit: (value: A) => void) => Disposable): Stream.Stream<A> =>
  Stream.callback<A>((queue) =>
    Effect.acquireRelease(
      Effect.sync(() => subscribe((value) => Queue.offerUnsafe(queue, value))),
      (subscription) => Effect.sync(() => subscription.dispose())
    )
  )

const observed = (host: HTMLElement, onResize: () => void) =>
  Effect.acquireRelease(
    Effect.sync(() => {
      const observer = new ResizeObserver(onResize)
      observer.observe(host)

      return observer
    }),
    (observer) => Effect.sync(() => observer.disconnect())
  )

export type Options = {
  readonly look: Look
  readonly reserved: (event: KeyboardEvent) => boolean
}

const opened = (host: HTMLElement, { look, reserved }: Options) =>
  Effect.acquireRelease(
    Effect.sync(() => {
      const terminal = new Terminal({
        fontFamily: look.fontFamily,
        fontSize: look.fontSize,
        fontWeight: look.fontWeight,
        fontWeightBold: look.fontWeightBold,
        theme: themeOf(look),
        scrollback: 10_000,
        allowProposedApi: false
      })

      const fit = new FitAddon()
      terminal.loadAddon(fit)
      terminal.attachCustomKeyEventHandler((event) => !reserved(event))
      terminal.open(host)
      fit.fit()

      return { terminal, fit }
    }),
    ({ terminal }) => Effect.sync(() => terminal.dispose())
  )

export const layer = (options: Options) =>
  Layer.succeed(
    Screens,
    Screens.of({
      open: Effect.fnUntraced(function* (host: HTMLElement) {
        const { terminal, fit } = yield* opened(host, options)
        yield* observed(host, () => fit.fit())

        const current = Effect.sync((): ScreenSize => ({ cols: terminal.cols, rows: terminal.rows }))

        return {
          write: (bytes: Uint8Array) => Effect.sync(() => terminal.write(bytes)),
          typed: Stream.merge(
            listening<string>((emit) => terminal.onData(emit)).pipe(Stream.map((text) => encoder.encode(text))),
            listening<string>((emit) => terminal.onBinary(emit)).pipe(Stream.map(binary))
          ),
          sizes: Stream.concat(
            Stream.fromEffect(current),
            listening<ScreenSize>((emit) => terminal.onResize(({ cols, rows }) => emit({ cols, rows })))
          ),
          focus: Effect.sync(() => terminal.focus())
        }
      })
    })
  )
