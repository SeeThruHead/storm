import { describe, expect, it } from "@effect/vitest"
import { Effect, Exit, Option, Schema, SubscriptionRef } from "effect"
import { Props, Reactive, UiState, View } from "spar"
import * as Testing from "spar/testing"

type Workspace = { readonly workspace: string; readonly name: string }

const Rename = Effect.fn("Rename")(
  (props: { readonly workspace: string; readonly name: string }) =>
    Effect.succeed({ said: `Renaming ${props.workspace}, now ${props.name}` }),
  Effect.map(View.of((props) => <p>{props.said}</p>)),
  Props.of({ workspace: Schema.String, name: Schema.String }),
)

const makeShell = (current: SubscriptionRef.SubscriptionRef<Option.Option<Workspace>>) =>
  Effect.fn("Shell")(
    function* () {
      const opened = yield* UiState.make("opened", Schema.String, "nothing")

      return {
        opened: UiState.value(opened),
        onRename: UiState.set(opened, "rename"),
        here: Reactive.map(Reactive.fromRef(current), Option.getOrNull),
      }
    },
    Effect.map(
      View.of(({ opened, onRename, here }) => (
        <main>
          <button onClick={onRename}>Rename</button>
          {opened === "rename" && here !== null ? (
            <Rename workspace={here.workspace} name={here.name} />
          ) : null}
        </main>
      )),
    ),
  )

const Locked = Effect.fn("Locked")(
  () => Effect.die("the vault is locked"),
  Effect.map(() => <p>Inside</p>),
)

const Opens = Effect.fn("Opens")(
  function* () {
    const open = yield* UiState.make("open", Schema.Boolean, false)

    return { open: UiState.value(open), onOpen: UiState.set(open, true) }
  },
  Effect.map(
    View.of(({ open, onOpen }) => (
      <main>
        <button onClick={onOpen}>Open</button>
        {open ? <Locked /> : null}
      </main>
    )),
  ),
)

describe("a Play test whose page has a part that crashed", () => {
  it.effect("names the crash when what it looks for is not there", () =>
    Effect.gen(function* () {
      const current = yield* SubscriptionRef.make(
        Option.some<Workspace>({ workspace: "w1", name: "Home" }),
      )
      const play = yield* Testing.play(makeShell(current))

      yield* play.click("button", "Rename")

      const missing = yield* Effect.flip(play.find("paragraph"))

      expect(missing._tag === "NotOnPage" && missing.crashed.length).toBe(1)
      expect(missing.message).toContain(
        "once the page settled. A part of the page crashed: [SPAR_REACTIVE_GIVEN_ONCE]",
      )
    }).pipe(Effect.scoped),
  )

  it.effect("names a crash that was not an Error by what it was", () =>
    Effect.gen(function* () {
      const play = yield* Testing.play(Opens)

      yield* play.click("button", "Open")

      const looked = yield* Effect.exit(play.find("paragraph"))
      const said = Exit.match(looked, { onFailure: String, onSuccess: () => "found" })

      expect(said).toContain("A part of the page crashed: the vault is locked")
    }).pipe(Effect.scoped),
  )

  it.effect("says nothing of crashes when none happened", () =>
    Effect.gen(function* () {
      const current = yield* SubscriptionRef.make(Option.none<Workspace>())
      const play = yield* Testing.play(makeShell(current))

      yield* play.click("button", "Rename")

      const looked = yield* Effect.exit(play.find("paragraph"))
      const said = Exit.match(looked, { onFailure: String, onSuccess: () => "found" })

      expect(said).toContain("SPAR_PLAY_NOT_ON_PAGE")
      expect(said).not.toContain("crashed")
    }).pipe(Effect.scoped),
  )
})
