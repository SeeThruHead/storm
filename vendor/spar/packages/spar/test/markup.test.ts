import { describe, expect, it } from "@effect/vitest"
import { Effect, Layer, SubscriptionRef } from "effect"
import { App, Markup, Reactive, Renderer, Server } from "spar"
import { jsx } from "spar/jsx-runtime"
import * as Testing from "spar/testing"
import { intrinsic } from "../src/render/internal/element.ts"
import { ArticleView } from "./markup.tsx"

const first = Markup.trusted("<h2>Why</h2><p>Because <em>types</em>.</p>")

const article = () => document.querySelector('[aria-label="Body"]')

const FirstArticle = () => jsx(ArticleView, { body: Reactive.succeed(first) })

const Typed = () => intrinsic("p", { markup: "<b>typed by a user</b>" })

describe("trusted markup", () => {
  it.live("is only what was marked as trusted: anything else dies with a code", () =>
    Effect.gen(function* () {
      const exit = yield* Effect.exit(Server.renderToString(Typed, { layer: Renderer.html }))

      expect(String(exit)).toContain("SPAR_ATTRIBUTE_NOT_SET")
    }),
  )

  it.live("is put in the element as HTML, and again when it changes", () =>
    Effect.gen(function* () {
      const body = yield* SubscriptionRef.make(first)
      const Article = () => jsx(ArticleView, { body: Reactive.fromRef(body) })

      yield* Testing.mount(Article)
      expect(article()?.innerHTML).toBe("<h2>Why</h2><p>Because <em>types</em>.</p>")

      yield* SubscriptionRef.set(body, Markup.trusted("<p>Next</p>"))
      yield* Testing.eventually(() => expect(article()?.innerHTML).toBe("<p>Next</p>"))
    }),
  )

  it.live("is drawn on the server, and hydrating keeps the nodes the server sent", () =>
    Effect.gen(function* () {
      const html = yield* Server.renderToString(FirstArticle, { layer: Renderer.html })
      const target = document.createElement("div")

      expect(html).toContain(
        '<article aria-label="Body"><h2>Why</h2><p>Because <em>types</em>.</p></article>',
      )

      target.insertAdjacentHTML("beforeend", html)
      yield* Effect.acquireRelease(
        Effect.sync(() => document.body.appendChild(target)),
        (node) => Effect.sync(() => node.remove()),
      )

      const sent = target.querySelector("em")

      yield* Effect.forkScoped(App.hydrate(FirstArticle, { target, layer: Layer.empty }), {
        startImmediately: true,
      })
      yield* Effect.sleep("20 millis")
      expect(target.querySelector("em")).toBe(sent)
      expect(target.querySelectorAll("article").length).toBe(1)
    }),
  )
})
