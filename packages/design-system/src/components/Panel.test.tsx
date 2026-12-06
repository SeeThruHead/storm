import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { View } from "spar"
import * as Testing from "spar/testing"
import { Panel, PanelBody, PanelHead, PanelSub, PanelTools } from "./Panel.tsx"

const Example = View.make("Example", {}, () => (
  <Panel label="Board">
    <PanelHead title="Board">
      <PanelSub>3 open</PanelSub>
      <PanelTools>
        <button type="button">Add</button>
      </PanelTools>
    </PanelHead>
    <PanelBody>
      <p>First</p>
      <p>Second</p>
    </PanelBody>
  </Panel>
))

it.live("a panel shows its header, its tools and everything it holds", () =>
  Effect.gen(function* () {
    yield* Testing.render(Example, {})
    const panel = yield* Testing.find("region", "Board")
    yield* Testing.find("heading", "Board")
    yield* Testing.find("button", "Add")
    expect(panel.textContent).toContain("3 open")
    expect(panel.textContent).toContain("FirstSecond")
  }).pipe(Effect.scoped)
)
