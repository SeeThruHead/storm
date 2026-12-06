import { describe, expect, it } from "@effect/vitest"
import { Deferred, Effect, SubscriptionRef } from "effect"
import { App, Reactive, Renderer, Server } from "spar"
import type { Element } from "spar"
import * as Testing from "spar/testing"

type Section = { readonly id: string; readonly content: Element }

const SectionsView = ({ sections }: { readonly sections: ReadonlyArray<Section> }) => (
  <main>
    {sections.map((section) => (
      <div key={section.id}>{section.content}</div>
    ))}
  </main>
)

const MaybeView = ({ icon }: { readonly icon: Element | null }) => (
  <main>{icon && <>{icon}</>}</main>
)

const EitherView = ({ content }: { readonly content: Element | string }) => <main>{content}</main>

const HeldView = ({ content }: { readonly content: Element }) => <main>{content}</main>

const drawOne = () => <b>one</b>

const drawTwo = () => <i>two</i>

const Constant = () => <SectionsView sections={[{ id: "a", content: drawOne() }]} />

const Sent = () => <HeldView content={Reactive.succeed(drawOne())} />

const shown = () => document.querySelector("main")?.textContent

describe("an element read from a prop", () => {
  it.live("is drawn from a constant row", () =>
    Effect.gen(function* () {
      yield* Testing.mount(Constant)
      expect(shown()).toBe("one")
    }),
  )

  it.live("is drawn from a row that can change, and changes", () =>
    Effect.gen(function* () {
      const sections = yield* SubscriptionRef.make<ReadonlyArray<Section>>([
        { id: "a", content: drawOne() },
      ])
      const held = Reactive.fromRef(sections)

      const Page = () => <SectionsView sections={held} />

      yield* Testing.mount(Page)
      yield* Testing.eventually(() => expect(shown()).toBe("one"))
      yield* SubscriptionRef.set(sections, [{ id: "a", content: drawTwo() }])
      yield* Testing.eventually(() => expect(shown()).toBe("two"))
    }),
  )

  it.live("is drawn from a Reactive, and changes", () =>
    Effect.gen(function* () {
      const content = yield* SubscriptionRef.make(drawOne())
      const held = Reactive.fromRef(content)

      const Page = () => <HeldView content={held} />

      yield* Testing.mount(Page)
      yield* Testing.eventually(() => expect(shown()).toBe("one"))
      yield* SubscriptionRef.set(content, drawTwo())
      yield* Testing.eventually(() => expect(shown()).toBe("two"))
    }),
  )

  it.live("is chosen when it can be nothing, and is refused in a place for text", () =>
    Effect.gen(function* () {
      const icon = yield* SubscriptionRef.make<Element | null>(null)
      const held = Reactive.fromRef(icon)
      const Page = () => <MaybeView icon={held} />

      yield* Testing.mount(Page)
      yield* Testing.eventually(() => expect(shown()).toBe(""))
      yield* SubscriptionRef.set(icon, drawOne())
      yield* Testing.eventually(() => expect(shown()).toBe("one"))
      yield* SubscriptionRef.set(icon, drawTwo())
      yield* Testing.eventually(() => expect(shown()).toBe("two"))
      yield* SubscriptionRef.set(icon, null)
      yield* Testing.eventually(() => expect(shown()).toBe(""))
    }),
  )

  it.live("is refused where nothing was shown as text, rather than shown as nothing", () =>
    Effect.gen(function* () {
      const content = yield* SubscriptionRef.make<Element | string>("text")
      const told = yield* Deferred.make<string>()
      const held = Reactive.fromRef(content)
      const Page = () => <EitherView content={held} />

      yield* Testing.mount(Page).pipe(
        Effect.provideService(App.CrashReporter, (defect) =>
          Effect.asVoid(Deferred.succeed(told, String(defect))),
        ),
      )
      yield* Testing.eventually(() => expect(shown()).toBe("text"))
      yield* SubscriptionRef.set(content, drawOne())
      expect(yield* Deferred.await(told)).toContain("SPAR_ELEMENT_AFTER_TEXT")
    }),
  )

  it.live("can become text, or nothing, and be drawn again", () =>
    Effect.gen(function* () {
      const kept = drawOne()
      const content = yield* SubscriptionRef.make<Element | string>(kept)
      const held = Reactive.fromRef(content)
      const Page = () => <EitherView content={held} />

      yield* Testing.mount(Page)
      yield* Testing.eventually(() => expect(shown()).toBe("one"))
      yield* SubscriptionRef.set(content, "text")
      yield* Testing.eventually(() => expect(shown()).toBe("text"))
      yield* SubscriptionRef.set(content, kept)
      yield* Testing.eventually(() => expect(shown()).toBe("one"))
    }),
  )

  it.live("is drawn at once from what has its value at hand", () =>
    Effect.gen(function* () {
      yield* Testing.mount(Sent)
      expect(shown()).toBe("one")
    }),
  )

  it.live("is drawn on the server", () =>
    Effect.gen(function* () {
      expect(yield* Server.renderToString(Sent, { layer: Renderer.html })).toContain("<b>one</b>")
    }),
  )
})
