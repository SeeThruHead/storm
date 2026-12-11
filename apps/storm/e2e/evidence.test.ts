import { assert, describe, it } from "@effect/vitest"
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { onTestFinished } from "vitest"
import { beyondKept, hasEvidence, keptEvidence, runFolderName } from "./evidence.ts"

const scratch = () => {
  const root = mkdtempSync(join(tmpdir(), "storm-evidence-"))
  onTestFinished(() => rmSync(root, { recursive: true, force: true }))

  return root
}

const resultsWith = (root: string, files: ReadonlyArray<string>): string => {
  const results = join(root, "test-results")
  files.forEach((file) => {
    mkdirSync(join(results, file, ".."), { recursive: true })
    writeFileSync(join(results, file), "kept")
  })

  return results
}

describe("evidence of a failed journey attempt", () => {
  it("is a console log, server log or trace anywhere under the results", () => {
    assert.isTrue(hasEvidence(["timings/a.json", "outbox-retry-chromium/trace.zip"]))
    assert.isFalse(hasEvidence(["timings/a.json", "timings/b.json"]))
  })

  it("is kept in a folder named by when the run started, safe on every file system", () => {
    assert.strictEqual(runFolderName("2026-12-06T15:44:00.026Z"), "2026-12-06T15-44-00.026Z")
  })

  it("keeps only the newest runs", () => {
    assert.deepStrictEqual(beyondKept(["2026-12-03", "2026-12-01", "2026-12-02"], 2), ["2026-12-01"])
    assert.deepStrictEqual(beyondKept(["2026-12-01"], 10), [])
  })

  it("is copied out of the results, which the next run clears, and old runs are removed", () => {
    const root = scratch()
    const evidence = join(root, ".evidence")
    mkdirSync(join(evidence, "2026-12-01T00-00-00.000Z"), { recursive: true })
    const results = resultsWith(root, ["timings/a.json", "outbox-retry-chromium/server.log"])

    const kept = keptEvidence({ results, evidence, startedAt: "2026-12-06T15:44:00.026Z", keep: 1 })

    assert.strictEqual(kept, join(evidence, "2026-12-06T15-44-00.026Z"))
    assert.deepStrictEqual(readdirSync(evidence), ["2026-12-06T15-44-00.026Z"])
    assert.deepStrictEqual(readdirSync(join(evidence, "2026-12-06T15-44-00.026Z", "outbox-retry-chromium")), [
      "server.log"
    ])
  })

  it("is not kept for a run where every attempt passed", () => {
    const root = scratch()
    const results = resultsWith(root, ["timings/a.json"])

    assert.isUndefined(
      keptEvidence({ results, evidence: join(root, ".evidence"), startedAt: "2026-12-06T15:44:00.026Z", keep: 10 })
    )
  })
})
