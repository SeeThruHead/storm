import { App, Component, Router, State as OneState, Store, UiState, View } from "spar"
import { describe, expect, it } from "@effect/vitest"
import { fireEvent, screen } from "@testing-library/dom"
import { Effect, Layer, Schema } from "effect"
import { SecureRandom } from "effect/crypto"
import { install, reported, uninstall } from "spar/devtools/client"
import { FetchHttpClient } from "effect/http"
import * as Cell from "../src/render/internal/cell.ts"
import { sparDevtools } from "spar/devtools/vite"
import * as Testing from "spar/testing"
import { DeskView } from "./timeline.tsx"

const State = Schema.Struct({ count: Schema.Finite })

type State = typeof State.Type

class Tally extends Store.Tag<Tally>()("test/Tally", {
  state: State,
  initialState: { count: 0 },
  actions: {
    added: Store.action(Schema.Struct({ by: Schema.Finite }), (state: State, { by }) => ({
      count: state.count + by,
    })),
  },
  selectors: { count: Store.selector(Schema.Finite, (state: State) => state.count) },
}) {}

const next = Router.route("/next")

const Desk = Effect.fn("Desk")(
  function* () {
    const tally = yield* Tally
    const router = yield* Router.Router

    return {
      count: tally.select.count,
      draft: yield* UiState.make("draft", Schema.String, ""),
      onAdd: tally.commands.added({ by: 1 }),
      onGo: router.go(next, {}),
    }
  },
  Effect.map(DeskView),
  Component.using(["Tally", "Router.Router"]),
)

const layer = Layer.mergeAll(Tally.layer, Router.Router.layerMemory("/")).pipe(
  Layer.provide(SecureRandom.layerWebCrypto),
  Layer.provideMerge(OneState.layer),
)

const mounted = Effect.gen(function* () {
  const target = yield* Effect.acquireRelease(
    Effect.sync(() => document.body.appendChild(document.createElement("div"))),
    (node) => Effect.sync(() => node.remove()),
  )

  yield* App.mount(Desk, { target, layer }).pipe(
    Effect.provideService(View.SlowAfter, Number.POSITIVE_INFINITY),
    Effect.forkScoped({ startImmediately: true }),
  )
})

const withTools = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  Effect.acquireUseRelease(
    Effect.sync(install),
    () => effect,
    () => Effect.sync(uninstall),
  )

const shown = (): ReadonlyArray<string | null> => {
  const draft = screen.getByLabelText("Draft")

  return [
    screen.getByLabelText("Count").textContent,
    draft instanceof HTMLInputElement ? draft.value : null,
    screen.getByLabelText("Timeline position").textContent,
  ]
}

const shows = (count: string, draft: string, position: string) =>
  Testing.eventually(() => expect(shown()).toEqual([count, draft, position]))

const under = (nodes: ReadonlyArray<Element>) =>
  Effect.sync(() => {
    Object.defineProperty(document, "elementsFromPoint", {
      configurable: true,
      value: () => [...nodes],
    })
  })

const gone = (id: string | null): Element => {
  const node = document.createElement("div")

  node.setAttribute("data-spar-view", id ?? "")

  return node
}

const facts = (table: string): ReadonlyArray<string> =>
  [...screen.getByLabelText(table, { exact: true }).querySelectorAll("tr")].map((row) =>
    [
      row.querySelector("th")?.textContent,
      row.querySelector("code")?.textContent,
      row.querySelector("small")?.textContent,
    ]
      .filter((part) => part !== "")
      .join(" "),
  )

const outlineBox = (): ReadonlyArray<string> => {
  const { left, top, width, height } = screen.getByLabelText("Highlighted component").style

  return [left, top, width, height]
}

const asked = Cell.make<ReadonlyArray<string>>([])

const answered = (address: string): Response => {
  const traceId = address.slice(address.lastIndexOf("/") + 1, address.lastIndexOf("?"))
  const first = address.includes("/backend/0/")

  asked.write([
    ...asked.read(),
    `${address.slice(address.indexOf("/@spar"), address.lastIndexOf("/") + 1)}${address.slice(address.lastIndexOf("?"))}`,
  ])

  return first
    ? Response.json([
        {
          name: "Tally.add",
          traceId,
          spanId: "backend-1",
          parentSpanId: null,
          startedAt: 1,
          endedAt: 3,
          failed: true,
          attributes: {},
        },
        {
          name: "Tally.still",
          traceId,
          spanId: "backend-2",
          parentSpanId: "backend-1",
          startedAt: 2,
          endedAt: null,
          failed: false,
          attributes: {},
        },
        {
          name: "elsewhere",
          traceId: "another",
          spanId: "x",
          parentSpanId: null,
          startedAt: 1,
          endedAt: 2,
          failed: false,
          attributes: {},
        },
      ])
    : address.includes("/backend/1/")
      ? Response.json({ not: "spans" })
      : new Response("not json", { status: 500 })
}

const addressOf = (input: URL | RequestInfo): string => {
  if (typeof input === "string") return input

  return input instanceof URL ? input.href : input.url
}

const backend: typeof globalThis.fetch = Object.assign(
  (input: URL | RequestInfo) => Promise.resolve(answered(addressOf(input))),
  { preconnect: () => undefined },
)

const traceShown = (): string | null | undefined =>
  screen.getByLabelText("Trace").querySelector("small")?.textContent

const spans = (): ReadonlyArray<string> =>
  [...screen.getByLabelText("Spans").querySelectorAll("li")].map((item) =>
    [
      item.getAttribute("data-where"),
      item.querySelector("strong")?.textContent,
      item.getAttribute("data-failed"),
      item.querySelector<HTMLElement>("[data-span-name]")?.style.paddingLeft,
    ].join(" "),
  )

const listed = (): ReadonlyArray<string | null | undefined> =>
  [...screen.getByLabelText("Everything that happened").querySelectorAll("ol li")].map((item) =>
    item.querySelector("[data-what]")?.textContent?.trim(),
  )

const rowsScrubbed = (): number =>
  document.querySelectorAll('[data-moment][data-scrubbed="yes"]').length

const eventFacts = (): ReadonlyArray<string | number | null | undefined> => {
  const cells = [...screen.getByLabelText("About the event").querySelectorAll("td")].map(
    (cell) => cell.textContent ?? "",
  )

  return [
    screen.getByLabelText("Event").querySelector("h2")?.textContent,
    cells[0],
    cells[1]?.length,
    cells[2]?.length,
    screen.getByLabelText("What the event carried").textContent,
  ]
}

const chained = (): ReadonlyArray<string> =>
  [...screen.getByLabelText("Cause and effect").querySelectorAll("li")].map(
    (item) =>
      `${item.textContent?.replace(/\s+/g, " ").trim()} | ${item.getAttribute("aria-current")}`,
  )

const branchesListed = (): ReadonlyArray<string> =>
  [...screen.getByLabelText("Branches").querySelectorAll("button")].map((button) =>
    [button.textContent, button.title, button.getAttribute("aria-pressed")].join(" | "),
  )

const liveness = (): string | null =>
  screen.getByLabelText("Timeline position").getAttribute("data-live")

const laneTracks = (): ReadonlyArray<string> =>
  [...document.querySelectorAll<HTMLElement>("[data-lane-track]")].map((track) =>
    track.style.background.slice(0, "linear-gradient".length),
  )

const lanesSurface = (): Element => {
  const found = document.querySelector("[data-lanes-surface]")
  if (found === null) throw new Error("no lanes")

  return found
}

describe("the lanes", () => {
  it.live("dragging across them lights up an event, and letting go shows that moment", () =>
    withTools(
      Effect.gen(function* () {
        yield* mounted
        yield* Testing.click("button", "Devtools")
        yield* Testing.fill("textbox", "Draft", "hi")
        yield* Testing.click("button", "Add")
        yield* Testing.eventually(() => expect(listed().length).toBeGreaterThan(1))

        yield* Effect.sync(() => fireEvent.pointerMove(lanesSurface(), { clientX: 0 }))
        expect(rowsScrubbed()).toBe(0)

        yield* Effect.sync(() => fireEvent.pointerDown(lanesSurface(), { clientX: 0 }))
        yield* Testing.eventually(() => expect(rowsScrubbed()).toBe(1))
        yield* Effect.sync(() => fireEvent.pointerMove(lanesSurface(), { clientX: 0 }))
        yield* Effect.sync(() => fireEvent.pointerUp(lanesSurface(), { clientX: 0 }))
        yield* Testing.eventually(() => {
          expect(rowsScrubbed()).toBe(0)
          expect(
            document.querySelector('[data-moment][aria-current="true"] [data-seq]')?.textContent,
          ).toBe("1")
        })
        yield* Testing.click("button", "Back to now")
      }).pipe(Effect.scoped),
    ),
  )

  it.live(
    "a fork from an earlier event is listed beside the main line, and switching goes back",
    () =>
      withTools(
        Effect.gen(function* () {
          yield* mounted
          yield* Testing.click("button", "Devtools")
          yield* Testing.fill("textbox", "Draft", "hi")
          yield* Testing.click("button", "Add")
          yield* Testing.eventually(() => expect(listed()).toHaveLength(2))
          yield* Testing.click("button", "Jump to 1")
          yield* Testing.click("button", "Fork from here")
          yield* Testing.eventually(() => expect(branchesListed()).toHaveLength(2))
          expect(branchesListed()).toEqual([
            "Main | 2 moments | false",
            "Fork 1 | 1 moments, forked at 1 | true",
          ])
          yield* Testing.click("button", "Main")
          yield* Testing.eventually(() =>
            expect(branchesListed()).toEqual([
              "Main | 2 moments | true",
              "Fork 1 | 1 moments, forked at 1 | false",
            ]),
          )
        }).pipe(Effect.scoped),
      ),
  )

  it.live("hide and show from the bar", () =>
    withTools(
      Effect.gen(function* () {
        yield* mounted
        yield* Testing.click("button", "Devtools")
        yield* Testing.click("button", "Lanes")
        yield* Testing.eventually(() =>
          expect(document.querySelector('[aria-label="Lanes"]')?.hasAttribute("hidden")).toBe(true),
        )
      }).pipe(Effect.scoped),
    ),
  )

  it.effect("a devtools start that fails is logged and still fails", () =>
    Effect.gen(function* () {
      const exit = yield* Effect.exit(reported(Effect.fail("no tools")))

      expect(exit._tag).toBe("Failure")
    }),
  )
})

const shortcut = (code: string) =>
  fireEvent.keyDown(document, { code, altKey: true, shiftKey: true })

const toggle = () => screen.getByRole("button", { name: "Devtools" })

const changedText = () => screen.getByLabelText("What the event changed").textContent ?? ""

const lanesButton = () => screen.getByRole("button", { name: "Lanes", hidden: true })

describe("devtools an app did not ask for", () => {
  it.live("once installed, an app that never mentions them gets the tools and the one log", () =>
    withTools(
      Effect.gen(function* () {
        yield* mounted
        yield* Testing.click("button", "Devtools")
        yield* Testing.fill("textbox", "Draft", "hi")
        yield* Testing.click("button", "Add")
        yield* Testing.fill("textbox", "Draft", "later")
        yield* shows("1", "later", "Now")
        expect(listed()).toEqual([
          'ui Desk . draft "hi"',
          'command test/Tally/added {"by":1}',
          'ui Desk . draft "later"',
        ])
        expect(screen.getByLabelText("Trace of 2").textContent).toHaveLength(32)
        yield* Testing.click("button", "Trace 2")
        yield* Testing.eventually(() =>
          expect(screen.getByLabelText("Trace shown").textContent).toBe("2 spans"),
        )

        expect(liveness()).toBe("yes")
        expect(laneTracks()).toEqual(["linear-gradient", "linear-gradient"])
        yield* Testing.click("button", "Jump to 1")
        yield* shows("0", "hi", "At 1")
        yield* Testing.eventually(() =>
          expect(eventFacts()).toEqual(["#1 Desk . draft", "ui", 32, 16, '"hi"']),
        )
        expect(chained()).toEqual(['1 ui Desk . draft "hi" | true'])
        expect(liveness()).toBe("no")
        yield* Testing.eventually(() => expect(changedText()).toMatch(/Desk \. draft.*"hi"/))
        expect(
          [...screen.getByLabelText("Everything that happened").querySelectorAll("ol li")].map(
            (item) => item.getAttribute("aria-current"),
          ),
        ).toEqual(["true", "false", "false"])
        yield* Testing.click("button", "Later")
        yield* shows("1", "hi", "At 2")

        const second = traceShown()

        yield* Testing.click("button", "Earlier")
        yield* Testing.click("button", "Earlier")
        yield* shows("0", "hi", "At 1")
        yield* Testing.eventually(() => expect(traceShown()).not.toBe(second))

        const first = traceShown()

        expect([first?.length, second?.length]).toEqual([32, 32])
        yield* Testing.click("button", "Trace 1")
        expect(traceShown()).toBe(first)
        yield* Testing.click("button", "Back to now")
        yield* shows("1", "later", "Now")
        fireEvent.click(screen.getByText('Desk . draft "hi"', { selector: "code" }))
        yield* shows("0", "hi", "At 1")
        yield* Testing.click("button", "Back to now")
        yield* shows("1", "later", "Now")
        yield* Testing.eventually(() =>
          expect(changedText()).toMatch(/Desk \. draft\s+"hi" → "later"/),
        )
        yield* Testing.click("button", "Earlier")
        yield* shows("1", "later", "At 3")
        yield* Testing.click("button", "Later")
        yield* shows("1", "later", "Now")
        expect(screen.getByLabelText("test/Tally position").textContent).toBe("live")

        fireEvent.keyDown(document, { code: "ArrowLeft" })
        shortcut("KeyX")
        yield* shows("1", "later", "Now")
        shortcut("ArrowLeft")
        yield* shows("1", "later", "At 3")
        shortcut("ArrowRight")
        yield* shows("1", "later", "Now")
        shortcut("ArrowLeft")
        yield* shows("1", "later", "At 3")
        shortcut("KeyX")
        shortcut("ArrowLeft")
        yield* shows("1", "hi", "At 2")
        shortcut("End")
        yield* shows("1", "later", "Now")

        const wasOpen = toggle().getAttribute("aria-expanded")
        const lanesWere = lanesButton().getAttribute("aria-pressed")

        shortcut("KeyD")
        shortcut("KeyL")
        yield* Testing.eventually(() =>
          expect([
            toggle().getAttribute("aria-expanded"),
            lanesButton().getAttribute("aria-pressed"),
          ]).toEqual([String(wasOpen !== "true"), String(lanesWere !== "true")]),
        )

        fireEvent.keyDown(document, { code: "KeyD" })
        fireEvent.keyDown(document, { code: "KeyL" })
        shortcut("KeyX")
        shortcut("KeyD")
        yield* Testing.eventually(() =>
          expect([
            toggle().getAttribute("aria-expanded"),
            lanesButton().getAttribute("aria-pressed"),
          ]).toEqual([String(wasOpen === "true"), String(lanesWere !== "true")]),
        )
      }),
    ),
  )

  it.live("a component picked on the page shows its data, and what each action changed", () =>
    withTools(
      Effect.gen(function* () {
        yield* mounted
        yield* Testing.click("button", "Devtools")
        yield* Testing.eventually(() =>
          expect(
            ["Picked component", "Where it is", "Services", "Failures it recovers from"].map(
              (label) => screen.getByLabelText(label).textContent,
            ),
          ).toEqual(["Nothing picked yet", "", "", ""]),
        )
        expect([facts("Props"), facts("UI state")]).toEqual([[], []])

        const draft = yield* Testing.find("textbox", "Draft")
        const tools = yield* Testing.find("button", "Devtools")

        yield* under([tools, document.body, draft])
        yield* Testing.click("button", "Pick a component")

        const veil = yield* Testing.find("button", "Pick a component on the page")
        const veilId = veil.getAttribute("data-spar-view")

        yield* Effect.sync(() => fireEvent.pointerMove(veil, { clientX: 10, clientY: 10 }))
        yield* Testing.eventually(() =>
          expect(screen.getByLabelText("Highlighted component").textContent).toBe("DeskView"),
        )
        expect(outlineBox()).toEqual(["0px", "0px", "0px", "0px"])
        yield* Effect.sync(() => fireEvent.click(veil, { clientX: 10, clientY: 10 }))
        yield* Testing.gone("button", "Pick a component on the page")
        yield* Testing.eventually(() => expect(facts("Props")).toContain('draft ""'))
        expect(screen.getByLabelText("Picked component").textContent).toBe("DeskView")
        expect(screen.getByLabelText("Where it is").textContent).toBe("Desk")
        expect(screen.getByLabelText("Services").textContent).toBe("Tally, Router.Router")
        expect(facts("Props")).toEqual([
          "count 0 test/Tally . count",
          'draft ""',
          'onAdd "action"',
          'onGo "action"',
        ])
        expect(facts("UI state")).toEqual(['draft ""'])

        yield* Testing.fill("textbox", "Draft", "hi")
        yield* Testing.click("button", "Add")
        yield* Testing.eventually(() =>
          expect(facts("Props").slice(0, 2)).toEqual(["count 1 test/Tally . count", 'draft "hi"']),
        )
        yield* Testing.eventually(() =>
          expect(
            [...screen.getByLabelText("What changed").querySelectorAll("li")].map(
              (item) => item.textContent,
            ),
          ).toEqual([
            'prop draft "" became "hi" after 1: ui Desk . draft',
            'state draft "" became "hi" after 1: ui Desk . draft',
            "prop count 0 became 1 after 2: command test/Tally/added",
          ]),
        )

        yield* under([yield* Testing.findText("Type a note")])
        yield* Testing.click("button", "Pick a component")
        yield* Effect.flatMap(Testing.find("button", "Pick a component on the page"), (over) =>
          Effect.sync(() => fireEvent.click(over, { clientX: 2, clientY: 2 })),
        )
        yield* Testing.eventually(() =>
          expect(screen.getByLabelText("Picked component").textContent).toBe("HintView"),
        )
        expect(screen.getByLabelText("Where it is").textContent).toBe("A view drawn by its parent")
        expect(screen.getByLabelText("Services").textContent).toBe(
          "None: a view cannot reach a service",
        )
        expect(facts("Props")).toEqual(['text "Type a note"'])
        expect(facts("UI state")).toEqual([])

        yield* under([gone(veilId)])
        yield* Testing.click("button", "Pick a component")
        yield* Effect.flatMap(Testing.find("button", "Pick a component on the page"), (over) =>
          Effect.sync(() => fireEvent.pointerMove(over, { clientX: 3, clientY: 3 })),
        )
        yield* Testing.eventually(() =>
          expect(screen.queryByLabelText("Highlighted component")).toBeNull(),
        )
        yield* Testing.press("Escape")
        yield* Testing.gone("button", "Pick a component on the page")

        yield* under([])
        yield* Testing.click("button", "Pick a component")
        yield* Testing.press("Escape")
        yield* Testing.gone("button", "Pick a component on the page")
        yield* Testing.press("a")
        yield* Testing.click("button", "Pick a component")
        yield* Effect.flatMap(Testing.find("button", "Pick a component on the page"), (over) =>
          Effect.sync(() => fireEvent.click(over, { clientX: 1, clientY: 1 })),
        )
        yield* Testing.eventually(() =>
          expect(screen.getByLabelText("Picked component").textContent).toBe("Nothing picked yet"),
        )
        expect(facts("Props")).toEqual([])
        expect(screen.getByLabelText("What changed").querySelectorAll("li")).toHaveLength(0)
        expect(screen.queryByLabelText("Highlighted component")).toBeNull()
      }),
    ),
  )

  it.live("an action can be opened as one waterfall of the page and the backend", () =>
    withTools(
      Effect.gen(function* () {
        yield* Effect.acquireRelease(
          Effect.sync(() => Reflect.set(globalThis, "sparBackends", 3)),
          () => Effect.sync(() => Reflect.deleteProperty(globalThis, "sparBackends")),
        )
        yield* mounted
        yield* Testing.click("button", "Devtools")
        expect(screen.getByLabelText("Trace shown").textContent).toBe("No trace picked yet")
        yield* Testing.click("button", "Add")
        yield* Testing.click("button", "Trace 1")
        yield* Testing.eventually(() =>
          expect(spans().map((span) => span.slice(0, 3))).toContain("bac"),
        )

        const drawn = spans()
        const [waitedLine, bar] = [
          ...(screen
            .getByLabelText("Spans")
            .querySelector('li[data-where="page"]')
            ?.querySelectorAll<HTMLElement>("[data-wait], [data-fill]") ?? []),
        ]

        expect([
          waitedLine?.getAttribute("data-waited"),
          waitedLine?.style.left,
          waitedLine?.style.width,
        ]).toEqual(["0.00%", bar?.style.left, "0.00%"])
        expect(bar?.style.left).toMatch(/^\d+\.\d\d%$/)
        expect(bar?.style.width).toMatch(/^\d+\.\d\d%$/)
        expect(screen.getByLabelText("Spans").querySelector("li [data-took]")?.textContent).toMatch(
          /^\d+\.\d ms$/,
        )

        expect(drawn.filter((span) => span.startsWith("page"))).toEqual([
          "page on click no 0px",
          "page test/Tally/added no 12px",
        ])
        expect(screen.getByLabelText("Spans").textContent).toMatch(/in Desk/)
        expect(drawn.filter((span) => span.startsWith("backend"))).toEqual([
          "backend Tally.add yes 0px",
          "backend Tally.still no 12px",
        ])
        expect(screen.getByLabelText("Trace shown").textContent).toBe("4 spans")

        const firstBar = screen.getByLabelText("Spans").querySelector("li")

        yield* Effect.sync(() => firstBar !== null && fireEvent.click(firstBar))
        yield* Testing.eventually(() =>
          expect(screen.getByLabelText("The picked span").textContent).toMatch(
            /^Tally\.add\nbackend · \d+\.\d ms · failed\nspan /,
          ),
        )
        expect(asked.read()).toEqual([
          "/@spar/backend/0/spans/?ask=1",
          "/@spar/backend/1/spans/?ask=1",
          "/@spar/backend/2/spans/?ask=1",
        ])
        yield* Testing.click("button", "Refresh trace")
        yield* Testing.eventually(() =>
          expect(asked.read().slice(3)).toEqual([
            "/@spar/backend/0/spans/?ask=2",
            "/@spar/backend/1/spans/?ask=2",
            "/@spar/backend/2/spans/?ask=2",
          ]),
        )
        yield* Testing.click("button", "Backend")
        yield* Testing.eventually(() =>
          expect(spans().every((line) => line.startsWith("backend "))).toBe(true),
        )
        expect(screen.getByRole("button", { name: "Backend" }).getAttribute("aria-pressed")).toBe(
          "true",
        )
        yield* Testing.click("button", "Everything")
        yield* Testing.eventually(() =>
          expect(screen.getByLabelText("Trace shown").textContent).toBe("4 spans"),
        )
      }).pipe(Effect.provideService(FetchHttpClient.Fetch, backend)),
    ),
  )

  it.live("without the install an app has no tools at all", () =>
    Effect.gen(function* () {
      yield* mounted
      yield* Testing.find("button", "Add")
      expect(screen.queryByRole("button", { name: "Devtools" })).toBeNull()
      expect(document.querySelector("[data-spar-devtools]")).toBeNull()
    }),
  )

  it.live("the entry the plugin adds installs the tools as it loads", () =>
    Effect.gen(function* () {
      yield* Effect.acquireRelease(
        Effect.promise(() => import("spar/devtools/entry")),
        () => Effect.sync(uninstall),
      )
      yield* mounted
      yield* Testing.find("button", "Devtools")
    }),
  )

  it("the Vite plugin only acts on the dev server, and adds the tools before the app", () => {
    expect(sparDevtools().apply).toBe("serve")
    expect(
      sparDevtools({ backends: ["http://api.test", "http://two.test"] }).transformIndexHtml(),
    ).toEqual([
      { tag: "script", children: "globalThis.sparBackends = 2", injectTo: "head-prepend" },
      {
        tag: "script",
        attrs: { type: "module", src: "/@id/spar/devtools/entry" },
        injectTo: "head-prepend",
      },
    ])

    const proxy = sparDevtools({ backends: ["http://api.test"] }).config().server.proxy

    expect(Object.keys(proxy)).toEqual(["/@spar/backend/0"])
    expect(proxy["/@spar/backend/0"]?.target).toBe("http://api.test")
    expect(proxy["/@spar/backend/0"]?.rewrite("/@spar/backend/0/spans/abc")).toBe("/spans/abc")
    expect(sparDevtools().config().server.proxy).toEqual({})
  })
})
