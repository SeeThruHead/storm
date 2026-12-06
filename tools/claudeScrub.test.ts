import { readFileSync } from "node:fs"
import { assert, describe, it } from "@effect/vitest"
import { Schema } from "effect"
import { leaks, redacted, scrubbed } from "./claudeScrub.ts"

const places = { home: "/home/someone", workdir: "/home/someone/tmp/claude-work-abc" }

const Hex = Schema.String.check(Schema.isPattern(/^[0-9a-f]{12}$/))

const Name = Schema.String.check(Schema.isPattern(/^[a-z]{3,10}$/))

describe("scrubbing a Claude recording", () => {
  it.prop(
    "leaves no email, no UUID but its own placeholders, and no key-looking string",
    { hex: Hex, name: Name, filler: Schema.String },
    ({ hex, name, filler }) => {
      const raw = [
        `{"session_id":"4f6c0f0e-6a59-4b9e-9d1e-${hex}"`,
        `"email":"${name}@${name}.com"`,
        `"key":"sk-ant-${hex}${hex}"`,
        `"note":${JSON.stringify(filler)}}`
      ].join(",")

      assert.deepStrictEqual(leaks(scrubbed(raw, places)), [])
    }
  )

  it("names the same id the same way everywhere, and different ids differently", () => {
    const raw = "toolu_01MwZp3mgMaJGp6jLjjpYHqP toolu_01MwZp3mgMaJGp6jLjjpYHqP toolu_02AbCdEfGhIjKlMnOp"

    assert.strictEqual(scrubbed(raw, places), "toolu_scrubbed1 toolu_scrubbed1 toolu_scrubbed2")
  })

  it("replaces the working folder and the home folder", () => {
    assert.strictEqual(
      scrubbed("/home/someone/tmp/claude-work-abc/x and /home/someone/.claude", places),
      "/work/x and /home/user/.claude"
    )
  })

  it("keeps the protocol's keys and values, and empties every other value to its kind", () => {
    const message = {
      type: "system",
      session_id: "s",
      skills: ["gmail"],
      account: { email: "someone@example.com" },
      apiKeySource: "oauth",
      message: { content: [{ type: "text", text: "hi", signature: "abc" }] }
    }

    assert.deepStrictEqual(redacted(message), {
      type: "system",
      session_id: "s",
      skills: [],
      account: {},
      apiKeySource: "",
      message: { content: [{ type: "text", text: "hi", signature: "" }] }
    })
  })
})

describe("the committed Claude recording", () => {
  it("holds no email, no UUID but the scrubbed placeholders, and nothing that looks like a key or token", () => {
    const fixture = readFileSync(new URL("./fixtures/claude-wire.json", import.meta.url), "utf8")

    assert.deepStrictEqual(leaks(fixture), [])
  })
})
