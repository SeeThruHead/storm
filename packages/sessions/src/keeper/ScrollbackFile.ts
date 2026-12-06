import { Effect, FileSystem, Ref, type Scope } from "effect"
import type { Scrollback } from "./Scrollback.ts"

export type ScrollbackFile = {
  readonly append: (chunk: Uint8Array, kept: Scrollback) => Effect.Effect<void>
}

const compactsAt = (limit: number) => limit * 2

const warnAndContinue = (path: string) => (cause: unknown) =>
  Effect.logWarning("terminal scrollback could not be written to disk", { "scrollback.path": path, cause })

export const open: (path: string) => Effect.Effect<ScrollbackFile, never, Scope.Scope | FileSystem.FileSystem> =
  Effect.fn("ScrollbackFile.open")(function* (path: string) {
    const fs = yield* FileSystem.FileSystem
    const file = yield* fs.open(path, { flag: "w" }).pipe(Effect.orDie)
    const onDisk = yield* Ref.make(0)

    const rewrite = (kept: Scrollback) =>
      file
        .truncate(0)
        .pipe(Effect.andThen(file.writeAll(kept.bytes)), Effect.andThen(Ref.set(onDisk, kept.bytes.length)))

    const extend = (chunk: Uint8Array) =>
      file.writeAll(chunk).pipe(Effect.andThen(Ref.update(onDisk, (size) => size + chunk.length)))

    const append = (chunk: Uint8Array, kept: Scrollback) =>
      Ref.get(onDisk).pipe(
        Effect.flatMap((size) => (size + chunk.length > compactsAt(kept.limit) ? rewrite(kept) : extend(chunk))),
        Effect.catch(warnAndContinue(path))
      )

    return { append }
  })
