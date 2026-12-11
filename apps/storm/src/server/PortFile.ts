import { Effect, FileSystem, Layer, Path, Predicate } from "effect"
import { HttpServer } from "effect/http"

export const fileName = "port"

const portOf = (address: HttpServer.HttpServer["Service"]["address"]): number | undefined =>
  Predicate.isTagged(address, "UnixPathAddress") ? undefined : address.port

export const written = Effect.fn("PortFile.written")(function* (data: string) {
  const server = yield* HttpServer.HttpServer
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const port = portOf(server.address)

  if (port === undefined) return
  const file = path.join(data, fileName)
  yield* fs.makeDirectory(data, { recursive: true })
  yield* fs.writeFileString(`${file}.next`, String(port))
  yield* fs.rename(`${file}.next`, file)
})

export const layer = (data: string) => Layer.effectDiscard(Effect.orDie(written(data)))
