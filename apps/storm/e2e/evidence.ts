import { cpSync, existsSync, readdirSync, rmSync } from "node:fs"
import { basename, join } from "node:path"

const evidenceNames = new Set(["console.log", "server.log", "trace.zip"])

export const hasEvidence = (files: ReadonlyArray<string>): boolean =>
  files.some((file) => evidenceNames.has(basename(file)))

export const runFolderName = (startedAt: string): string => startedAt.replaceAll(":", "-")

export const beyondKept = (runs: ReadonlyArray<string>, keep: number): ReadonlyArray<string> =>
  runs.toSorted().slice(0, Math.max(0, runs.length - keep))

export type EvidenceRun = {
  readonly results: string
  readonly evidence: string
  readonly startedAt: string
  readonly keep: number
}

export const keptEvidence = ({ results, evidence, startedAt, keep }: EvidenceRun): string | undefined => {
  if (!existsSync(results)) return undefined

  if (!hasEvidence(readdirSync(results, { recursive: true }).map(String))) return undefined
  const run = join(evidence, runFolderName(startedAt))
  cpSync(results, run, { recursive: true })
  beyondKept(readdirSync(evidence), keep).forEach((old) =>
    rmSync(join(evidence, old), { recursive: true, force: true })
  )

  return run
}
