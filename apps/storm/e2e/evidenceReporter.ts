import { resolve } from "node:path"
import type { FullResult, Reporter } from "@playwright/test/reporter"
import { keptEvidence } from "./evidence.ts"

const appRoot = resolve(import.meta.dirname, "..")

export default class EvidenceReporter implements Reporter {
  onEnd(result: FullResult): void {
    const kept = keptEvidence({
      results: resolve(appRoot, "test-results"),
      evidence: resolve(appRoot, "e2e", ".evidence"),
      startedAt: result.startTime.toISOString(),
      keep: 10
    })

    if (kept === undefined) return
    process.stdout.write(`\nA journey attempt failed. Its traces, console and server logs are kept in ${kept}\n`)
  }
}
