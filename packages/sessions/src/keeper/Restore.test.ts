import { assert, describe, it } from "@effect/vitest"
import { NodeName, TerminalId } from "@storm/kernel/Ids.ts"
import { Schema } from "effect"
import { RecordFile, RecordState, freshNote, plan, restoredNote, type KeptRecord } from "./Restore.ts"

const Spec = Schema.Struct({
  program: Schema.Literals(["claude", "/usr/local/bin/claude", "codex", "bash"]),
  cwd: Schema.Literals(["/home/sth/a", "/home/sth/b"]),
  state: Schema.Literals(["Running", "Exited", "Stopped"]),
  folder: Schema.optional(Schema.Literals(["/home/sth/a/moved", "/tmp"])),
  lastActive: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 1_000_000 }))
})

const Specs = Schema.Array(Spec).check(Schema.isMaxLength(12))

const owner = NodeName.make("shane")

const recordOf = (spec: typeof Spec.Type, at: number): KeptRecord => ({
  terminal: {
    id: TerminalId.make(`01900000-0000-7000-8000-${String(at).padStart(12, "0")}`),
    node: NodeName.make(`shane-terminal-${at + 1}`),
    owner,
    title: spec.program,
    cwd: spec.cwd,
    command: [spec.program],
    size: { cols: 80, rows: 24 },
    state: { _tag: "Running" }
  },
  state: spec.state === "Exited" ? { _tag: "Exited", code: 0 } : { _tag: spec.state },
  lastActive: spec.lastActive,
  ...(spec.folder === undefined ? {} : { folder: spec.folder })
})

const recordsOf = (specs: ReadonlyArray<typeof Spec.Type>) => specs.map(recordOf)

const programName = (record: KeptRecord) => (record.terminal.command[0] ?? "").split("/").at(-1)

const resumes = (command: ReadonlyArray<string>) => command.includes("--continue") || command.includes("resume")

describe("Restore.plan", () => {
  it.prop(
    "brings back every terminal that was running, once, and nothing that exited or was stopped",
    { specs: Specs },
    ({ specs }) => {
      const records = recordsOf(specs)
      const restored = plan(records).map((restore) => restore.record.terminal.id)

      const running = records
        .filter((record) => RecordState.isAnyOf(["Running"])(record.state))
        .map((record) => record.terminal.id)

      assert.deepStrictEqual(restored, running)
    }
  )

  it.prop(
    "in each folder at most one claude and one codex terminal resumes, the most recently active, and the rest start fresh and say so",
    { specs: Specs },
    ({ specs }) => {
      const restores = plan(recordsOf(specs)).filter((restore) => programName(restore.record) !== "bash")

      const groups = Map.groupBy(restores, (restore) => `${programName(restore.record)} ${restore.record.terminal.cwd}`)

      ;[...groups.values()].forEach((group) => {
        const resuming = group.filter((restore) => resumes(restore.command))
        const latest = Math.max(...group.map((restore) => restore.record.lastActive))

        assert.strictEqual(resuming.length, 1)
        assert.strictEqual(resuming[0]?.record.lastActive, latest)
        assert.strictEqual(resuming[0]?.note, restoredNote)
        group
          .filter((restore) => !resumes(restore.command))
          .forEach((restore) => {
            assert.deepStrictEqual(restore.command, restore.record.terminal.command)
            assert.strictEqual(restore.note, freshNote)
          })
      })
    }
  )

  it.prop("a shell reruns its own command in its own folder", { specs: Specs }, ({ specs }) => {
    plan(recordsOf(specs))
      .filter((restore) => programName(restore.record) === "bash")
      .forEach((restore) => {
        assert.deepStrictEqual(restore.command, restore.record.terminal.command)
        assert.strictEqual(restore.note, restoredNote)
      })
  })

  it.prop(
    "a terminal comes back in the folder it was last seen in, or where it started when none was seen",
    { specs: Specs },
    ({ specs }) => {
      plan(recordsOf(specs)).forEach((restore) => {
        assert.strictEqual(restore.cwd, restore.record.folder ?? restore.record.terminal.cwd)
      })
    }
  )

  it("resumes claude with --continue and codex with resume --last", () => {
    const [claude, codex] = plan(
      recordsOf([
        { program: "/usr/local/bin/claude", cwd: "/home/sth/a", state: "Running", lastActive: 1 },
        { program: "codex", cwd: "/home/sth/a", state: "Running", lastActive: 1 }
      ])
    )

    assert.deepStrictEqual(claude?.command, ["/usr/local/bin/claude", "--continue"])
    assert.deepStrictEqual(codex?.command, ["codex", "resume", "--last"])
  })
})

describe("RecordFile", () => {
  it.prop("a record read back from its file is the record that was written", { specs: Specs }, ({ specs }) => {
    const records = recordsOf(specs)
    const read = records.map((record) => Schema.decodeSync(RecordFile)(Schema.encodeSync(RecordFile)(record)))

    assert.deepStrictEqual(read, records)
  })
})
