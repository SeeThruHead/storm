import * as Path from "node:path"

const sharedPackages = new Set(["kernel", "primitives", "framework", "lint", "testing", "design-system", "terminal"])

export const isContext = (name: string): boolean => !sharedPackages.has(name)

const posix = (file: string): string => file.split(Path.sep).join("/")

const workspaceFolder = /^.*\/(packages|apps)\/([^/]+)(?:\/|$)/

export const packageOf = (file: string): string | undefined => {
  const found = workspaceFolder.exec(posix(Path.resolve(file)))

  if (found?.[1] !== "packages") return undefined

  return found[2]
}

const packageSource = /^.*\/packages\/([^/]+)\/src\/(.+)$/

export const sourcePath = (file: string): string | undefined => {
  const found = packageSource.exec(posix(Path.resolve(file)))

  return found === null ? undefined : `${found[1]}/${found[2]}`
}

const appEntry = /\/apps\/[^/]+\/src\/(client\/)?main\.ts$/

const toolScript = /\/tools\/[^/]+\.ts$/

export const isEntryPoint = (file: string): boolean => {
  const path = posix(Path.resolve(file))

  return appEntry.test(path) || toolScript.test(path)
}

const isTestFile = (path: string): boolean => path.endsWith(".test.ts") || path.includes("/test/")

export const mayImportSql = (file: string): boolean => {
  const path = posix(Path.resolve(file))

  if (path.endsWith("Repo.ts")) return true

  if (path.endsWith("/migrations.ts")) return true

  if (isTestFile(path)) return true

  return packageOf(path) === "framework"
}

const workspacePackage = /^@storm\/([^/]+)/

export const targetPackage = (file: string, specifier: string): string | undefined =>
  specifier.startsWith(".")
    ? packageOf(Path.resolve(Path.dirname(file), specifier))
    : workspacePackage.exec(specifier)?.[1]

export const contextImportViolation = (file: string, specifier: string): string | undefined => {
  const from = packageOf(file)
  const target = targetPackage(file, specifier)

  if (from === undefined || target === undefined) return undefined

  if (from === target || !isContext(target)) return undefined

  return `packages/${from} must not import the ${target} context; work that spans contexts belongs in apps/storm`
}
