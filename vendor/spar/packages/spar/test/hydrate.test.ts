import { describe, expect, it } from "@effect/vitest"
import { fireEvent, screen } from "@testing-library/dom"
import { Deferred, Effect, Exit, Layer, Scope, SubscriptionRef } from "effect"
import { App, Reactive, Renderer, Server } from "spar"
import * as Testing from "spar/testing"
import type { Fruit } from "./pages.tsx"
import { fruits, makePage } from "./shop.ts"

type Shop = ReturnType<typeof makePage>

const page = (target: HTMLElement) =>
  Effect.acquireRelease(
    Effect.sync(() => document.body.appendChild(target)),
    (node) => Effect.sync(() => node.remove()),
  )

const shownWith = Effect.fnUntraced(function* (
  html: string,
  component: Shop,
  show: typeof App.hydrate,
) {
  const target = document.createElement("div")

  target.insertAdjacentHTML("beforeend", html)
  yield* page(target)

  const kept = [...target.querySelectorAll("*")]
  const up = yield* Deferred.make<void>()

  yield* Effect.forkScoped(
    show(component, { target, layer: Layer.empty, shown: Deferred.succeed(up, undefined) }),
    { startImmediately: true },
  )

  return { target, kept, up }
})

const shape = (html: string): string => html.replaceAll("<!---->", "").replaceAll(' value=""', "")

const settledHtml = ({
  target,
  up,
}: {
  readonly target: HTMLElement
  readonly up: Deferred.Deferred<void>
}) =>
  Effect.andThen(
    Effect.andThen(
      Deferred.await(up),
      Testing.eventually(() => expect(target.querySelector("aside")?.textContent).toBe("3 lines")),
    ),
    Effect.sync(() => shape(target.innerHTML)),
  )

const freshlyMounted = Effect.fnUntraced(function* (component: Shop) {
  const scope = yield* Scope.make()
  const shown = yield* Scope.provide(shownWith("", component, App.mount), scope)
  const html = yield* settledHtml(shown)

  yield* Scope.close(scope, Exit.void)

  return html
})

describe("taking over a page a server sent", () => {
  it.live("the server's nodes are kept, and the page works and matches a fresh one", () =>
    Effect.gen(function* () {
      const list = yield* SubscriptionRef.make(fruits)
      const component = makePage(Reactive.fromRef(list))
      const html = yield* Server.renderToString(component, { layer: Renderer.html })
      const fresh = yield* freshlyMounted(component)
      const shown = yield* shownWith(html, component, App.hydrate)
      const { target, kept } = shown

      expect(screen.queryByText("Loading the report")).toBeNull()
      expect(yield* settledHtml(shown)).toBe(fresh)
      expect([...target.querySelectorAll("*")]).toEqual(kept)
      expect(kept.every((node) => node.isConnected)).toBe(true)

      yield* Effect.sync(() => fireEvent.click(screen.getByRole("button", { name: "Add <one>" })))
      yield* Testing.eventually(() =>
        expect(target.querySelector("p")?.textContent).toBe("Count: 3 items"),
      )
      yield* SubscriptionRef.set(list, [
        { id: "c", name: "Cherry" },
        { id: "a", name: "Apple" },
      ])
      yield* Testing.eventually(() =>
        expect([...target.querySelectorAll("li")].map((item) => item.textContent)).toEqual([
          "Cherry",
          "Apple",
        ]),
      )

      expect(target.querySelector("li:last-child")).toBe(kept.find((node) => node.tagName === "LI"))
      expect([...target.querySelectorAll("dt")].map((term) => term.textContent)).toEqual(["c", "a"])
    }),
  )

  it.live("whatever the server sent that does not fit is put right", () =>
    Effect.gen(function* () {
      const list = yield* SubscriptionRef.make<ReadonlyArray<Fruit>>(fruits)
      const component = makePage(Reactive.fromRef(list))
      const fresh = yield* freshlyMounted(component)
      const html = yield* Server.renderToString(component, { layer: Renderer.html })
      const spoiled = [
        html.replace("<h1>", "<h2>").replace("</h1>", "</h2>"),
        html.replace("<!--[-->", "").replace("<li>Apple</li>", "<li>Apple</li><li>Extra</li>"),
        html.replace("<br>", "<br><hr>stray text"),
        html.replace("<dt>a</dt>", "").replace("<!--,-->", "").replace("<!--]-->", ""),
        html.replace(/<!---->/g, "").replace("<output", "plain<output"),
        html.replace(/<!---->/g, ""),
        "<p>Something else entirely</p> and text",
      ]
      const repaired = yield* Effect.forEach(spoiled, (sent) =>
        Effect.scoped(Effect.flatMap(shownWith(sent, component, App.hydrate), settledHtml)),
      )

      expect(repaired).toEqual(spoiled.map(() => fresh))
    }),
  )

  it.live("an app can say when its first picture is up, mounted or taken over", () =>
    Effect.gen(function* () {
      const component = makePage(Reactive.succeed(fruits))
      const up = yield* Deferred.make<string>()
      const telling = (how: string) => Effect.asVoid(Deferred.succeed(up, how))
      const target = document.createElement("div")

      yield* page(target)
      yield* Effect.forkScoped(
        App.hydrate(component, { target, layer: Layer.empty, shown: telling("taken over") }),
        { startImmediately: true },
      )

      expect(yield* Deferred.await(up)).toBe("taken over")
      expect(target.querySelector("aside")?.textContent).toBe("3 lines")
    }),
  )

  it.live("an empty page is simply filled in", () =>
    Effect.gen(function* () {
      const component = makePage(Reactive.succeed(fruits))
      const fresh = yield* freshlyMounted(component)
      const shown = yield* shownWith("", component, App.hydrate)

      expect(yield* settledHtml(shown)).toBe(fresh)
    }),
  )
})
