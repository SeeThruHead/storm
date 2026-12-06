import { NodeName, TerminalId } from "@storm/kernel/Ids.ts"
import { Effect, Option, Schema } from "effect"
import { chatAgent, closing, currentSlice, slices, cards, paneFolder, windowOwner } from "./Derive.ts"
import { Live, Page } from "./Live.ts"
import { StormApi } from "./StormApi.ts"

export type Command<A, I> = {
  readonly name: string
  readonly args: Schema.Codec<A, I>
  readonly run: (args: A) => Effect.Effect<void, never, Live | StormApi>
}

export const define = <A, I>(
  name: string,
  args: Schema.Codec<A, I>,
  run: (args: A) => Effect.Effect<void, never, Live | StormApi>
): Command<A, I> => ({
  name,
  args,
  run
})

const wrapped = (index: number, length: number): number => ((index % length) + length) % length

const pickSliceAt = Effect.fn("Commands.sliceAt")(function* (index: number) {
  const live = yield* Live
  const state = yield* live.state.get
  const all = slices(state)
  const target = all[index]
  if (target === undefined) return
  yield* live.commands.slicePicked(target.node)
})

export const pickSlice = define("slice.pick", Schema.Struct({ slice: NodeName }), ({ slice }) =>
  Effect.flatMap(Effect.service(Live), (live) => live.commands.slicePicked(slice))
)

export const sliceAt = define("slice.at", Schema.Struct({ index: Schema.Int }), ({ index }) => pickSliceAt(index))

export const nextSlice = define("slice.next", Schema.Struct({}), () =>
  Effect.gen(function* () {
    const live = yield* Live
    const state = yield* live.state.get
    const all = slices(state)
    const at = Option.match(currentSlice(state), {
      onNone: () => -1,
      onSome: (slice) => all.findIndex((other) => other.node === slice.node)
    })
    yield* pickSliceAt(wrapped(at + 1, Math.max(all.length, 1)))
  })
)

export const pickAgent = define("agent.pick", Schema.Struct({ agent: Schema.NullOr(NodeName) }), ({ agent }) =>
  Effect.flatMap(Effect.service(Live), (live) => live.commands.agentPicked(agent))
)

export const stepAgent = define(
  "agent.step",
  Schema.Struct({ by: Schema.Literals([-1, 1]) }),
  Effect.fn("Commands.stepAgent")(function* ({ by }: { readonly by: -1 | 1 }) {
    const live = yield* Live
    const state = yield* live.state.get
    const all = cards(state)
    const at = all.findIndex((card) => card.node === state.viewer.agent)
    const from = at === -1 && by === -1 ? 0 : at
    const target = all[wrapped(from + by, Math.max(all.length, 1))]
    if (target === undefined) return
    yield* live.commands.agentPicked(target.node)
  })
)

export const openPage = define("page.open", Schema.Struct({ page: Schema.NullOr(Page) }), ({ page }) =>
  Effect.flatMap(Effect.service(Live), (live) => live.commands.pageOpened(page))
)

export const toggleTheme = define("theme.toggle", Schema.Struct({}), () =>
  Effect.gen(function* () {
    const live = yield* Live
    const state = yield* live.state.get
    yield* live.commands.themeSet(state.viewer.theme === "dark" ? "light" : "dark")
  })
)

export const nextScreen = define("screen.next", Schema.Struct({}), () =>
  Effect.gen(function* () {
    const live = yield* Live
    const state = yield* live.state.get
    const at = state.screens.findIndex((screen) => screen.name === state.viewer.screen)
    const target = state.screens[wrapped(at + 1, Math.max(state.screens.length, 1))]
    if (target === undefined) return
    yield* live.commands.screenUsed(target.name)
  })
)

const startingSize = { cols: 80, rows: 24 }

export const refreshTerminals = Effect.gen(function* () {
  const { call } = yield* StormApi
  const live = yield* Live
  const terminals = yield* call("ListTerminals", {})
  yield* live.commands.terminalsLoaded(terminals)
}).pipe(
  Effect.tapCause((cause) => Effect.logWarning("Could not list terminals", cause)),
  Effect.ignore
)

export const splitPane = define("pane.split", Schema.Struct({}), () =>
  Effect.gen(function* () {
    const { call } = yield* StormApi
    const live = yield* Live
    const state = yield* live.state.get
    const owner = windowOwner(state)
    if (Option.isNone(owner)) return
    const folder = paneFolder(state)
    const title = Option.match(chatAgent(state), { onNone: () => "shell", onSome: (agent) => `shell for ${agent}` })
    const started = yield* call("StartTerminal", {
      owner: owner.value,
      size: startingSize,
      title,
      ...Option.match(folder, { onNone: () => ({}), onSome: (cwd) => ({ cwd }) })
    })
    yield* refreshTerminals
    yield* live.commands.panePicked(started.id)
  }).pipe(
    Effect.tapCause((cause) => Effect.logWarning("Could not split a pane", cause)),
    Effect.ignore
  )
)

export const closePane = define("pane.close", Schema.Struct({}), () =>
  Effect.gen(function* () {
    const { call } = yield* StormApi
    const live = yield* Live
    const state = yield* live.state.get
    const pane = closing(state)
    if (Option.isNone(pane)) return
    yield* call("StopTerminal", { id: pane.value.id })
    yield* refreshTerminals
    yield* live.commands.panePicked(null)
  }).pipe(
    Effect.tapCause((cause) => Effect.logWarning("Could not close a pane", cause)),
    Effect.ignore
  )
)

export const showTerminals = define("terminals.show", Schema.Struct({}), () =>
  Effect.gen(function* () {
    const live = yield* Live
    const state = yield* live.state.get
    const agent = chatAgent(state)
    if (Option.isNone(agent)) return
    yield* live.commands.terminalsShown(agent.value)
    yield* refreshTerminals
  })
)

export const refreshTerminalList = define("terminals.refresh", Schema.Struct({}), () => refreshTerminals)

export const pickPane = define("pane.pick", Schema.Struct({ pane: TerminalId }), ({ pane }) =>
  Effect.flatMap(Effect.service(Live), (live) => live.commands.panePicked(pane))
)
