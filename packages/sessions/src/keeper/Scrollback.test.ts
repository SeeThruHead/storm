import { assert, describe, it } from "@effect/vitest"
import { Bytes, Schema } from "effect"
import * as Scrollback from "./Scrollback.ts"

const Chunk = Schema.Uint8Array
const Limit = Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 64 }))

const fill = (limit: number, chunks: ReadonlyArray<Uint8Array>) =>
  chunks.reduce(Scrollback.append, Scrollback.empty(limit))

const tailOf = (bytes: Uint8Array, count: number) => bytes.slice(Math.max(0, bytes.length - count))

describe("Scrollback", () => {
  it.prop(
    "keeps exactly the last limit bytes of everything written, in order",
    { limit: Limit, chunks: Schema.Array(Chunk) },
    ({ limit, chunks }) => {
      const written = Bytes.concat(chunks)

      assert.deepStrictEqual(fill(limit, chunks).bytes, tailOf(written, limit))
    }
  )

  it.prop("never holds more than its limit", { limit: Limit, chunks: Schema.Array(Chunk) }, ({ limit, chunks }) => {
    assert.isAtMost(fill(limit, chunks).bytes.length, limit)
  })

  it.prop(
    "how output is split into chunks does not change what is kept",
    { limit: Limit, first: Chunk, second: Chunk },
    ({ limit, first, second }) => {
      assert.deepStrictEqual(fill(limit, [first, second]).bytes, fill(limit, [Bytes.concat([first, second])]).bytes)
    }
  )

  it.prop(
    "recent gives the last count bytes kept",
    { limit: Limit, count: Limit, chunks: Schema.Array(Chunk) },
    ({ limit, count, chunks }) => {
      const scrollback = fill(limit, chunks)

      assert.deepStrictEqual(Scrollback.recent(scrollback, count), tailOf(scrollback.bytes, count))
    }
  )
})
