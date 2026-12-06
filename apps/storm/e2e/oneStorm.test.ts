import { assert, describe, it } from "@effect/vitest"
import { secondStormRefused, sharedStormRefused, stepsAsking } from "./oneStorm.ts"

const spec = [
  "// Generated from: e2e/features/outbox.feature",
  'import { test } from "../../../steps/fixtures.ts";',
  "",
  "test.describe('Nothing I send is lost', () => {",
  "",
  "  test.beforeEach('Background', async ({ Given, When, fresh, page }, testInfo) => { if (testInfo.error) return;",
  "    await Given('a Storm of its own is running', null, { fresh }); ",
  "    await When('I open my own Storm', null, { fresh, page }); ",
  "  });",
  "  ",
  "  test('A pane opened while its answer was lost starts one terminal', async ({ When, Then, own, page }) => { ",
  "    await When('I press \"%\"', null, { page }); ",
  "    await Then('Storm\\'s terminals number one', null, { own }); ",
  "  });",
  "",
  "  test('Another scenario', async ({ Then, own }) => { ",
  "    await Then('this other step asks for the own Storm', null, { own }); ",
  "  });",
  "});"
].join("\n")

const paneScenarioLine = 11

describe("one Storm of its own per browser", () => {
  it("finds the steps of one scenario, its Background included, that ask for each Storm", () => {
    assert.deepStrictEqual(stepsAsking(spec, paneScenarioLine, "fresh"), [
      "Given a Storm of its own is running",
      "When I open my own Storm"
    ])
    assert.deepStrictEqual(stepsAsking(spec, paneScenarioLine, "own"), ["Then Storm's terminals number one"])
  })

  it("refuses a second Storm with an error naming the steps that ask for each", () => {
    const refusal = secondStormRefused(spec, paneScenarioLine, "fresh", "own").message

    assert.include(refusal, "two Storms of their own: the fresh Storm and the own Storm")
    assert.include(
      refusal,
      'Steps asking for the fresh Storm: "Given a Storm of its own is running", "When I open my own Storm".'
    )
    assert.include(refusal, `Steps asking for the own Storm: "Then Storm's terminals number one".`)
    assert.notInclude(refusal, "this other step")
  })
})

describe("the shared Storm inside a scenario with a Storm of its own", () => {
  it("is refused with an error naming the step and the Storm it is logged into", () => {
    const refusal = sharedStormRefused("When I open it", "fresh", "http://127.0.0.1:4320/").message

    assert.include(refusal, 'The step "When I open it" opens the shared Storm (http://127.0.0.1:4320/)')
    assert.include(refusal, "logged into the fresh Storm")
  })
})
