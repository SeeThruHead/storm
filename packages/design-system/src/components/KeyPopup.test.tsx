import { expect, it } from "@effect/vitest"
import { Effect, Ref } from "effect"
import { Reactive, compose, withProps } from "spar"
import * as Testing from "spar/testing"
import { ctrlAKeys } from "../samples.ts"
import { KeyPopup } from "./KeyPopup.tsx"

it.live("the key popup lists every next key by group, and clicking one reports the key it stands for", () =>
  Effect.gen(function* () {
    const pressed = yield* Ref.make<ReadonlyArray<string>>([])
    const Example = compose(withProps({}))(() => (
      <KeyPopup
        prefix="Ctrl+A"
        groups={Reactive.succeed(ctrlAKeys)}
        onKey={(key) => Ref.update(pressed, (all) => [...all, key])}
      />
    ))
    yield* Testing.mount(Example)
    yield* Testing.find("dialog", "Ctrl+A keys")
    const chat = yield* Testing.find("region", "Chat")
    expect(chat.querySelectorAll("button")).toHaveLength(7)
    const agents = yield* Testing.find("button", "n p agent after, before")
    agents.click()
    const seen = yield* Ref.get(pressed).pipe(
      Effect.repeat({ until: (all) => all.length > 0 }),
      Effect.timeout("1 second")
    )
    expect(seen).toEqual(["n"])
  }).pipe(Effect.scoped)
)
