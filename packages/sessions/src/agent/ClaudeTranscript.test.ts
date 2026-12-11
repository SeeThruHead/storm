import { BunServices } from "@effect/platform-bun"
import { assert, describe, it } from "@effect/vitest"
import { Effect, Fiber, FileSystem, Ref, Schema, Stream } from "effect"
import { SecureRandom } from "effect/crypto"
import { ClaudeSessionId } from "./ClaudeCode.ts"
import * as ClaudeTranscript from "./ClaudeTranscript.ts"

const fixture = new URL("./fixtures/storm-pm-session.jsonl", import.meta.url).pathname

const session = ClaudeSessionId.make("f450afcc-a863-4183-9fd9-bd5acbcb8a6f")

const nextSession = ClaudeSessionId.make("982ff6a1-99c2-4718-86f4-5e493dfc5a1d")

const fixtureLines = FileSystem.FileSystem.use((fs) => fs.readFileString(fixture)).pipe(
  Effect.map(ClaudeTranscript.completeLines)
)

const shown = (entry: {
  readonly _tag: string
  readonly text?: string
  readonly tool?: string
  readonly summary?: string
}) => (entry.tool === undefined ? `${entry._tag} ${entry.text}` : `${entry.tool} ${entry.summary}`)

const expected = [
  "UserTurn storm-window: Hi storm-pm, this is a test from the deploy. Reply with one short sentence saying you can hear me.",
  'tell_storm_window {"text":"Yes, I can hear you loud and clear."}',
  "AgentTurn I sent Shane a one-line reply through storm-window saying I can hear him clearly."
]

const Line = Schema.String.check(Schema.isPattern(/^[^\n]+$/))

describe("ClaudeTranscript", () => {
  it.effect("turns a real storm-pm session into Shane's message, the tool call and the reply, skipping the rest", () =>
    Effect.gen(function* () {
      const lines = yield* fixtureLines

      assert.deepStrictEqual(lines.flatMap(ClaudeTranscript.draftsOf).map(shown), expected)
    }).pipe(Effect.provide(BunServices.layer))
  )

  it.prop(
    "keeps only lines that are finished, so a line still being written is read next time",
    { lines: Schema.Array(Line), partial: Line },
    ({ lines, partial }) => {
      const written = lines.map((line) => `${line}\n`).join("")

      assert.deepStrictEqual(
        ClaudeTranscript.completeLines(`${written}${partial}`),
        lines.filter((line) => line.trim() !== "")
      )
    }
  )

  it.live(
    "follows the agent's own files: the history first, then each new line, including a turn Claude starts in a new file",
    () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem
        const home = yield* fs.makeTempDirectoryScoped()
        const folder = `${home}/.claude/projects/-home-sth-storm-pm`
        const lines = yield* fixtureLines
        yield* fs.makeDirectory(folder, { recursive: true })
        yield* fs.writeFileString(`${folder}/${session}.jsonl`, `${lines.slice(0, 2).join("\n")}\n`)
        const sessions = yield* Ref.make<ReadonlyArray<ClaudeSessionId>>([session])

        const followed = yield* ClaudeTranscript.follow(home, Ref.get(sessions)).pipe(
          Stream.take(6),
          Stream.runCollect,
          Effect.forkScoped
        )

        yield* Effect.sleep(ClaudeTranscript.pollEvery)
        yield* fs.writeFileString(`${folder}/${session}.jsonl`, `${lines.join("\n")}\n`)
        yield* Effect.sleep(ClaudeTranscript.pollEvery)
        yield* fs.writeFileString(`${folder}/${nextSession}.jsonl`, `${lines.join("\n")}\n`)
        yield* Ref.set(sessions, [session, nextSession])
        const entries = yield* Fiber.join(followed)

        assert.deepStrictEqual(Array.from(entries).map(shown), [...expected, ...expected])
        assert.strictEqual(new Set(Array.from(entries).map((entry) => entry.id)).size, 6)
      }).pipe(Effect.scoped, Effect.provide([BunServices.layer, SecureRandom.layerWebCrypto])),
    { timeout: 10_000 }
  )
})
