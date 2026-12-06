import type { TerminalId } from "@storm/kernel/Ids.ts"
import { Effect, FileSystem, Path, Schema } from "effect"
import { type KeptRecord, RecordFile } from "./Restore.ts"

const recordSuffix = ".json"

export const fileOf = (path: Path.Path, directory: string, terminal: TerminalId) =>
  path.join(directory, `${terminal}${recordSuffix}`)

export const logOf = (path: Path.Path, directory: string, terminal: TerminalId) =>
  path.join(directory, `${terminal}.log`)

export const write = Effect.fn("Records.write")(function* (directory: string, record: KeptRecord) {
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const file = fileOf(path, directory, record.terminal.id)
  yield* Schema.encodeEffect(RecordFile)(record).pipe(
    Effect.flatMap((text) => fs.writeFileString(file, text)),
    Effect.catch((cause) => Effect.logWarning("a terminal's record could not be written", { file, cause }))
  )
})

const readOne = (fs: FileSystem.FileSystem, file: string) =>
  fs.readFileString(file).pipe(
    Effect.flatMap(Schema.decodeEffect(RecordFile)),
    Effect.map((record): ReadonlyArray<KeptRecord> => [record]),
    Effect.catch((cause) =>
      Effect.as(Effect.logWarning("a terminal's record could not be read; it is not restored", { file, cause }), [])
    )
  )

export const readAll = Effect.fn("Records.readAll")(function* (directory: string) {
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const names = yield* fs.readDirectory(directory).pipe(Effect.orElseSucceed((): ReadonlyArray<string> => []))
  const files = names.filter((name) => name.endsWith(recordSuffix)).map((name) => path.join(directory, name))
  const read = yield* Effect.forEach(files, (file) => readOne(fs, file))

  return read.flat()
})

export const earlierOutput = Effect.fn("Records.earlierOutput")(function* (directory: string, terminal: TerminalId) {
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path

  return yield* fs.readFile(logOf(path, directory, terminal)).pipe(Effect.orElseSucceed(() => new Uint8Array()))
})
