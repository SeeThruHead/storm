import { describe, expect, it } from "@effect/vitest"
import * as ScreensFake from "@storm/terminal/ScreensFake.ts"
import { Effect } from "effect"
import { chordInDocument, inDocument, textsOf, until } from "../shell/Shell.testing.ts"

const paneTitles = (root: Element) => textsOf(root, ".terminal-pane .pane-title")

const pickedSlice = (root: Element) => textsOf(root, '.slice[aria-current="true"] .sl-name').join("")

const sameList = (want: ReadonlyArray<string>) => (got: ReadonlyArray<string>) =>
  got.length === want.length && got.every((one, index) => one === want[index])

const started = Effect.fnUntraced(function* (fake: Effect.Success<typeof ScreensFake.make>) {
  const root = yield* inDocument(fake.layer)
  yield* until(
    () => pickedSlice(root),
    (picked) => picked === "storm-pm"
  )

  return root
})

describe("terminal panes", () => {
  it.live("Ctrl+A % splits into a shell whose output and typing travel over RPC, and Ctrl+A x closes it", () =>
    Effect.gen(function* () {
      const fake = yield* ScreensFake.make
      const root = yield* started(fake)
      yield* chordInDocument("%")

      const screen = yield* fake.next
      const prompt = yield* ScreensFake.shows(screen, "shane@fake $ ")
      yield* screen.type("echo storm\r")
      const echoed = yield* ScreensFake.shows(screen, "echo storm\r")

      expect(prompt).toContain("shane@fake $ ")
      expect(echoed).toContain("echo storm\r")
      yield* until(() => paneTitles(root), sameList(["shell for storm-pm"]))

      yield* chordInDocument("x")
      yield* until(() => paneTitles(root), sameList([]))
    }).pipe(Effect.scoped)
  )

  it.live("an agent's own terminals are counted on its card and shown as panes only when asked", () =>
    Effect.gen(function* () {
      const fake = yield* ScreensFake.make
      const root = yield* started(fake)
      yield* until(
        () => root.textContent ?? "",
        (text) => text.includes("1 terminal")
      )
      expect(paneTitles(root)).toStrictEqual([])

      const lead = Array.from(root.querySelectorAll<HTMLButtonElement>(".strip button")).find((card) =>
        (card.textContent ?? "").includes("storm-lead")
      )

      lead?.click()
      yield* chordInDocument("t")

      const screen = yield* fake.next
      const shown = yield* ScreensFake.shows(screen, "storm-lead@sthdev")

      expect(shown).toContain("storm-lead@sthdev")
      yield* until(() => paneTitles(root), sameList(["shell"]))
    }).pipe(Effect.scoped)
  )
})
