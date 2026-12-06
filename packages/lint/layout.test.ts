import { describe, expect, it } from "vitest"
import {
  contextImportViolation,
  isContext,
  isEntryPoint,
  mayImportSql,
  packageOf,
  sourcePath,
  targetPackage
} from "./layout.ts"

const repo = "/repo"

describe("isContext", () => {
  it("treats every package as a context except the shared foundations", () => {
    expect(
      ["kernel", "primitives", "framework", "lint", "testing", "design-system", "terminal"].filter(isContext)
    ).toEqual([])
    expect(["topology", "sessions", "a-package-added-later"].every(isContext)).toBe(true)
  })
})

describe("packageOf and sourcePath", () => {
  it("name the innermost package a file sits in, and nothing for apps or loose files", () => {
    expect(packageOf(`${repo}/packages/sessions/src/Session.ts`)).toBe("sessions")
    expect(packageOf(`${repo}/packages/lint/fixtures/packages/comms/src/Channel.ts`)).toBe("comms")
    expect(packageOf(`${repo}/packages/lint/fixtures/apps/storm/src/main.ts`)).toBeUndefined()
    expect(packageOf(`${repo}/tools/attribution.ts`)).toBeUndefined()
  })

  it("give a package file's path under src, prefixed with its package", () => {
    expect(sourcePath(`${repo}/packages/framework/src/Action.ts`)).toBe("framework/Action.ts")
    expect(sourcePath(`${repo}/packages/framework/vitest.config.ts`)).toBeUndefined()
  })
})

describe("isEntryPoint", () => {
  it("is true only for an app's server and client main.ts and the repo's tool scripts", () => {
    expect(isEntryPoint(`${repo}/apps/storm/src/main.ts`)).toBe(true)
    expect(isEntryPoint(`${repo}/apps/storm/src/client/main.ts`)).toBe(true)
    expect(isEntryPoint(`${repo}/tools/attribution-hook.ts`)).toBe(true)
    expect(isEntryPoint(`${repo}/apps/storm/src/Routes.ts`)).toBe(false)
    expect(isEntryPoint(`${repo}/packages/framework/src/main.ts`)).toBe(false)
  })
})

describe("mayImportSql", () => {
  it("allows repositories, migrations, tests and the framework, and nothing else", () => {
    expect(mayImportSql(`${repo}/packages/work/src/TicketRepo.ts`)).toBe(true)
    expect(mayImportSql(`${repo}/packages/work/src/migrations.ts`)).toBe(true)
    expect(mayImportSql(`${repo}/packages/work/src/Tickets.test.ts`)).toBe(true)
    expect(mayImportSql(`${repo}/packages/work/test/support.ts`)).toBe(true)
    expect(mayImportSql(`${repo}/packages/framework/src/Database.ts`)).toBe(true)
    expect(mayImportSql(`${repo}/packages/work/src/Tickets.ts`)).toBe(false)
  })
})

describe("targetPackage", () => {
  it("resolves workspace specifiers and relative paths to the package they land in", () => {
    const file = `${repo}/packages/sessions/src/Session.ts`

    expect(targetPackage(file, "@storm/topology/Graph.ts")).toBe("topology")
    expect(targetPackage(file, "../../topology/src/Graph.ts")).toBe("topology")
    expect(targetPackage(file, "./Status.ts")).toBe("sessions")
    expect(targetPackage(file, "effect")).toBeUndefined()
  })
})

describe("contextImportViolation", () => {
  const sessions = `${repo}/packages/sessions/src/Session.ts`

  it("refuses a package importing another context, by name or by relative path", () => {
    expect(contextImportViolation(sessions, "@storm/topology")).toBe(
      "packages/sessions must not import the topology context; work that spans contexts belongs in apps/storm"
    )
    expect(contextImportViolation(sessions, "../../comms/src/Channel.ts")).toContain("the comms context")
    expect(contextImportViolation(`${repo}/packages/kernel/src/Ids.ts`, "@storm/work")).toContain("packages/kernel")
  })

  it("allows the shared foundations, a context's own files, and the app above every context", () => {
    expect(contextImportViolation(sessions, "@storm/kernel/Ids.ts")).toBeUndefined()
    expect(contextImportViolation(sessions, "@storm/framework")).toBeUndefined()
    expect(contextImportViolation(sessions, "@storm/primitives/EventLog.ts")).toBeUndefined()
    expect(contextImportViolation(sessions, "./Status.ts")).toBeUndefined()
    expect(contextImportViolation(`${repo}/apps/storm/src/main.ts`, "@storm/topology")).toBeUndefined()
    expect(contextImportViolation(sessions, "effect")).toBeUndefined()
  })
})
