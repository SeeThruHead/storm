import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { Reactive, compose, withProps } from "spar"
import * as Testing from "spar/testing"
import { ctrlAKeys } from "../samples.ts"
import { recordClicks } from "../test/Clicks.ts"
import { KeyPopup } from "./KeyPopup.tsx"

it.live("the key popup lists every next key by group, and clicking one reports the key it stands for", () =>
  Effect.gen(function* () {
    const { note, after } = yield* recordClicks
    const Example = compose(withProps({}))(() => (
      <KeyPopup prefix="Ctrl+A" groups={Reactive.succeed(ctrlAKeys)} onKey={note} />
    ))

    yield* Testing.mount(Example)
    yield* Testing.find("dialog", "Ctrl+A keys")
    const panes = yield* Testing.find("region", "Panes")
    expect(panes.querySelectorAll("button")).toHaveLength(3)

    const agents = yield* Testing.find("button", "n p agent after, before")
    agents.click()
    const pressed = yield* after(1)
    expect(pressed).toEqual(["n"])
  }).pipe(Effect.scoped)
)
