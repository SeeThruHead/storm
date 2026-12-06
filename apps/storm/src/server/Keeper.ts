import * as TerminalKeeper from "@storm/sessions/keeper/TerminalKeeper.ts"
import { Effect, FileSystem, Layer, Path } from "effect"

export type Settings = {
  readonly data: string
  readonly home: string
  readonly shell: string
  readonly path: string
}

const scrollbackLimit = 1_048_576

const kept = Effect.fn("Keeper.kept")(function* (settings: Settings) {
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const directory = path.join(settings.data, "terminals")
  yield* fs.makeDirectory(directory, { recursive: true })

  return TerminalKeeper.layer({
    directory,
    scrollbackLimit,
    env: { PATH: settings.path, HOME: settings.home, TERM: "xterm-256color" },
    shell: [settings.shell, "-l"],
    home: settings.home
  })
})

export const layer = (settings: Settings) => Layer.unwrap(kept(settings))
