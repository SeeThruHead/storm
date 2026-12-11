import { KeyPopup } from "@storm/design-system/components/KeyPopup.tsx"
import { ThemeStyle } from "@storm/design-system/components/ThemeStyle.tsx"
import { Effect, Option } from "effect"
import { Events, Handle, Reactive, View } from "spar"
import { currentScreen } from "./Derive.ts"
import type { Screen } from "./Layout.ts"
import { bindings, isPrefix, keyGroups } from "./Keys.ts"
import { Live } from "./Live.ts"
import { Mount } from "./Mount.tsx"
import { OutboxStatus } from "./OutboxStatus.tsx"
import { queuePress } from "./PressQueue.ts"
import { waitingLine } from "./Presses.ts"

const groups = keyGroups(bindings)

const ignored = (key: string): boolean => key === "Shift" || key === "Control" || key === "Alt" || key === "Meta"

export const Shell = Effect.fn("Shell")(
  function* () {
    const live = yield* Live

    const prefix = Reactive.map(live.state, (state) => state.viewer.prefix)
    const keys = yield* Handle.make

    const run = (press: string) =>
      Effect.andThen(live.commands.prefixSet(false), queuePress(press).pipe(Effect.provideService(Live, live)))

    const onKey = Effect.fnUntraced(function* (event: KeyboardEvent) {
      if (isPrefix(event)) {
        yield* Effect.sync(() => event.preventDefault())
        yield* live.commands.prefixSet(true)

        return yield* Handle.focus(keys)
      }

      const waiting = yield* prefix.get

      if (!waiting || ignored(event.key)) return
      yield* Effect.sync(() => event.preventDefault())
      yield* run(event.key)
    })

    yield* Events.onDocument("keydown", onKey)

    return {
      prefix,
      keys,
      theme: Reactive.map(live.state, (state) => state.viewer.theme),
      motion: Reactive.map(live.state, (state) => state.viewer.motion),
      waiting: Reactive.map(live.state, (state) => waitingLine(state.presses, state.refusedPress)),
      screen: yield* Reactive.mapBy(
        (screen: Screen) => screen.name,
        Mount,
        (screen) => ({
          placement: Reactive.map(screen, (now) => now.root)
        })
      )(Reactive.map(live.state, (state) => Option.toArray(currentScreen(state)))),
      onPress: (press: string) => Effect.asVoid(run(press))
    }
  },
  Effect.map(
    View.of((props) => (
      <div class="storm" data-theme={props.theme} data-motion={props.motion}>
        <ThemeStyle />
        <OutboxStatus />
        {props.screen}
        {props.waiting === null ? null : (
          <p class="press-waiting" role="status">
            {props.waiting}
          </p>
        )}
        {props.prefix ? (
          <div class="keys-layer" tabIndex={-1} ref={props.keys}>
            <KeyPopup prefix="Ctrl+A" groups={groups} onKey={props.onPress} />
          </div>
        ) : null}
      </div>
    ))
  )
)
