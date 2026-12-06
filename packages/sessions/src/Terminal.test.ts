import { assert, describe, it } from "@effect/vitest"
import { Schema } from "effect"
import { lastBytes, stripAnsi } from "./Terminal.ts"

const Chunks = Schema.Array(Schema.Uint8Array)
const Limit = Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 64 }))

const joined = (chunks: ReadonlyArray<Uint8Array>): ReadonlyArray<number> =>
  chunks.flatMap((chunk) => Array.from(chunk))

describe("lastBytes", () => {
  it.prop(
    "keeps the end of the output, never more than asked",
    { chunks: Chunks, limit: Limit },
    ({ chunks, limit }) => {
      const all = joined(chunks)
      const kept = Array.from(lastBytes(chunks, limit))

      assert.strictEqual(kept.length, Math.min(limit, all.length))
      assert.deepStrictEqual(kept, all.slice(all.length - kept.length))
    }
  )
})

describe("stripAnsi", () => {
  it("removes colours, cursor moves and window titles but keeps the text", () => {
    assert.strictEqual(stripAnsi("\u001b]0;storm\u0007\u001b[32mready\u001b[0m on \u001b[2K:5173"), "ready on :5173")
  })

  it.prop("leaves text with no escape codes as it is", { text: Schema.String }, ({ text }) => {
    const plain = text.replaceAll("\u001b", "")

    assert.strictEqual(stripAnsi(plain), plain)
  })
})
