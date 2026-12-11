export type StormOfItsOwn = "fresh" | "own" | "real" | "seeded" | "assumed"

const stepCall = /^\s*await (\w+)\('((?:[^'\\]|\\.)*)', [^{]*\{([^}]*)\}\);\s*$/

const blockFrom = (lines: ReadonlyArray<string>, start: number): ReadonlyArray<string> => {
  const rest = lines.slice(start)
  const end = rest.findIndex((line, index) => index > 0 && line.trimStart().startsWith("});"))

  return end === -1 ? rest : rest.slice(0, end)
}

const backgroundOf = (lines: ReadonlyArray<string>): ReadonlyArray<string> => {
  const start = lines.findIndex((line) => line.trimStart().startsWith("test.beforeEach("))

  return start === -1 ? [] : blockFrom(lines, start)
}

const asking =
  (fixture: StormOfItsOwn) =>
  (line: string): ReadonlyArray<string> => {
    const call = stepCall.exec(line)

    if (call === null) return []
    const [, keyword = "", text = "", fixtures = ""] = call
    const names = fixtures.split(",").map((name) => name.trim())

    return names.includes(fixture) ? [`${keyword} ${text.replaceAll("\\'", "'")}`] : []
  }

export const stepsAsking = (spec: string, testLine: number, fixture: StormOfItsOwn): ReadonlyArray<string> => {
  const lines = spec.split("\n")

  return [...backgroundOf(lines), ...blockFrom(lines, testLine - 1)].flatMap(asking(fixture))
}

const listed = (steps: ReadonlyArray<string>): string =>
  steps.length === 0 ? "(none found)" : steps.map((step) => `"${step}"`).join(", ")

export const secondStormRefused = (spec: string, testLine: number, first: StormOfItsOwn, second: StormOfItsOwn) =>
  new Error(
    [
      `This scenario logs one browser into two Storms of their own: the ${first} Storm and the ${second} Storm.`,
      "Both logins set the same cookie (cookies ignore the port), so the second replaces the first, and the page's next call to the first Storm is refused as Unidentified.",
      `Steps asking for the ${first} Storm: ${listed(stepsAsking(spec, testLine, first))}.`,
      `Steps asking for the ${second} Storm: ${listed(stepsAsking(spec, testLine, second))}.`,
      `Use one Storm in every step; "a Storm of its own is running" is the fresh one.`
    ].join("\n")
  )

export const sharedStormRefused = (step: string, which: StormOfItsOwn, url: string) =>
  new Error(
    [
      `The step "${step}" opens the shared Storm (${url}) in a browser logged into the ${which} Storm.`,
      "Both logins use the same cookie (cookies ignore the port), so the shared Storm doesn't know the token and the page is refused as Unidentified.",
      `Open the ${which} Storm's own url in every step of this scenario, or leave out "a Storm of its own" to use the shared one.`
    ].join("\n")
  )
