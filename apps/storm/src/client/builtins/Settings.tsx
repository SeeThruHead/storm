import { Node } from "@storm/graph/Definition.ts"
import { Motion, Theme } from "@storm/identity/Preference.ts"
import { NodeName } from "@storm/kernel/Ids.ts"
import { Effect, Option, Schema } from "effect"
import { Events, Props, View } from "spar"
import { define, noEvents } from "../shell/Component.ts"
import type { LiveState } from "../shell/Live.ts"
import { setPreferences } from "../shell/PreferencesCommands.ts"
import { Sdk } from "../shell/Sdk.ts"
import { chooseProcess, saveMapping } from "../shell/SettingsCommands.ts"
import { asChoices, boundariesShown, defaultProcess, fieldName, notPlaced, ruleText } from "../shell/SettingsRows.ts"

const NoOptions = Schema.Struct({})

const decodeFields = Schema.decodeUnknownOption(Schema.Record(Schema.String, Schema.String))

type Submit = SubmitEvent & { readonly currentTarget: HTMLFormElement }

type Picked = Event & { readonly currentTarget: HTMLSelectElement }

type Ticked = Event & { readonly currentTarget: HTMLInputElement }

const fieldsIn = (form: HTMLFormElement) =>
  Option.getOrElse(decodeFields(Object.fromEntries(new FormData(form))), () => ({}))

const motionChoices: ReadonlyArray<{ readonly value: Motion; readonly label: string }> = [
  { value: "device", label: "Follow this device's setting" },
  { value: "reduce", label: "Always reduce movement" },
  { value: "full", label: "Always show movement" }
]

const themeChoices: ReadonlyArray<{ readonly value: Theme; readonly label: string }> = [
  { value: "dark", label: "Dark" },
  { value: "light", label: "Light" }
]

const decodeTheme = Schema.decodeUnknownOption(Theme)

const decodeMotion = Schema.decodeUnknownOption(Motion)

type RuleRow = {
  readonly key: string
  readonly index: number
  readonly text: string
  readonly sidebar: string
  readonly strip: string
}

const ruleRows = (state: LiveState): ReadonlyArray<RuleRow> =>
  state.mapping.rules.map((rule, index) => ({
    key: `${state.mapping.name}|${index}|${rule.place.sidebar?.as ?? notPlaced}|${rule.place.strip?.as ?? notPlaced}`,
    index,
    text: ruleText(rule),
    sidebar: rule.place.sidebar?.as ?? notPlaced,
    strip: rule.place.strip?.as ?? notPlaced
  }))

type ProcessRow = { readonly name: string; readonly display: string; readonly roles: string; readonly board: string }

const processRows = (state: LiveState): ReadonlyArray<ProcessRow> =>
  Object.values(state.processes.known).map((process) => ({
    name: process.name,
    display: process.name === state.processes.fallback ? `${process.display} (the default)` : process.display,
    roles: process.roles.join(", "),
    board: process.board.join(", ")
  }))

type TeamRow = { readonly name: NodeName; readonly display: string; readonly process: string }

const teamRows = (state: LiveState): ReadonlyArray<TeamRow> =>
  Object.entries(state.graph.nodes).flatMap(([name, node]) =>
    Node.isAnyOf(["Group"])(node)
      ? [
          {
            name: NodeName.make(name),
            display: node.display,
            process: node.process ?? defaultProcess
          }
        ]
      : []
  )

const processChoices = (state: LiveState) => [
  { value: defaultProcess, label: "the default" },
  ...Object.values(state.processes.known).map((process) => ({ value: process.name, label: process.display }))
]

const RuleRowShape = Schema.Struct({
  key: Schema.String,
  index: Schema.Int,
  text: Schema.String,
  sidebar: Schema.String,
  strip: Schema.String
})

const PlacementSelect = Props.view({ row: RuleRowShape, area: Schema.Literals(["sidebar", "strip"]) })(
  ({ row, area }) => (
    <select name={fieldName(row.index, area)} aria-label={`${row.text}: ${area}`}>
      {asChoices.map((choice) => (
        <option key={choice.value} value={choice.value} selected={row[area] === choice.value}>
          {choice.label}
        </option>
      ))}
    </select>
  )
)

export const Settings = define({
  name: "storm/settings",
  options: NoOptions,
  publishes: noEvents,
  view: Effect.fn("Settings")(
    function* (_props: { readonly options: typeof NoOptions.Type }) {
      const sdk = yield* Sdk

      return {
        rules: sdk.live.select(ruleRows),
        processes: sdk.live.select(processRows),
        teams: sdk.live.select(teamRows),
        processChoices: sdk.live.select(processChoices),
        theme: sdk.live.select((state) => state.viewer.theme),
        motion: sdk.live.select((state) => state.viewer.motion),
        performance: sdk.live.select((state) => state.viewer.performance),
        notice: sdk.live.select((state) => state.viewer.editor.notice),
        boundaries: sdk.live.select((state) => boundariesShown(state.graph).join(" and ") || "none yet"),
        onMapping: (event: Submit) => sdk.commands.run(saveMapping, { fields: fieldsIn(event.currentTarget) }),
        onProcess: (team: NodeName) => (event: Picked) =>
          sdk.commands.run(chooseProcess, { team, process: event.currentTarget.value }),
        onTheme: (event: Picked) =>
          Option.match(decodeTheme(event.currentTarget.value), {
            onNone: () => Effect.void,
            onSome: (theme) => sdk.commands.run(setPreferences, { preferences: { theme } })
          }),
        onMotion: (event: Picked) =>
          Option.match(decodeMotion(event.currentTarget.value), {
            onNone: () => Effect.void,
            onSome: (motion) => sdk.commands.run(setPreferences, { preferences: { motion } })
          }),
        onPerformance: (event: Ticked) =>
          sdk.commands.run(setPreferences, { preferences: { performance: event.currentTarget.checked } })
      }
    },
    Effect.map(
      View.of((props) => (
        <section class="stage-area settings" aria-label="Settings">
          <h2>Settings</h2>
          <p class="ge-notice" role="status">
            {props.notice}
          </p>
          <section class="st-section" aria-labelledby="st-mapping">
            <h3 id="st-mapping">Mapping</h3>
            <p class="muted">
              Where each part of the graph shows on the screen. The first rule that fits a node places it.
            </p>
            <form class="st-rules" aria-label="Mapping rules" onSubmit={Events.prevent(props.onMapping)}>
              {props.rules.map((row) => (
                <div key={row.key} class="st-rule">
                  <span class="st-rule-text">{row.text}</span>
                  <label>
                    in the sidebar as
                    <PlacementSelect row={row} area="sidebar" />
                  </label>
                  <label>
                    on the strip as
                    <PlacementSelect row={row} area="strip" />
                  </label>
                </div>
              ))}
              <div class="ge-form-foot">
                <button type="submit" class="btn primary">
                  Save the mapping
                </button>
              </div>
            </form>
          </section>
          <section class="st-section" aria-labelledby="st-processes">
            <h3 id="st-processes">Processes</h3>
            <table class="st-table">
              <thead>
                <tr>
                  <th scope="col">Process</th>
                  <th scope="col">Roles</th>
                  <th scope="col">Board</th>
                </tr>
              </thead>
              <tbody>
                {props.processes.map((row) => (
                  <tr key={row.name}>
                    <td>{row.display}</td>
                    <td>{row.roles}</td>
                    <td>{row.board}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <ul class="st-teams" aria-label="The process each team runs">
              {props.teams.map((row) => (
                <li key={row.name}>
                  <label>
                    {`${row.display} runs`}
                    <select aria-label={`Process for ${row.display}`} onChange={props.onProcess(row.name)}>
                      {props.processChoices.map((choice) => (
                        <option key={choice.value} value={choice.value} selected={row.process === choice.value}>
                          {choice.label}
                        </option>
                      ))}
                    </select>
                  </label>
                </li>
              ))}
            </ul>
          </section>
          <section class="st-section" aria-labelledby="st-widgets">
            <h3 id="st-widgets">Widgets</h3>
            <label class="st-check">
              <input type="checkbox" checked={props.performance} onChange={props.onPerformance} />
              Show performance numbers
            </label>
            <label>
              Movement on the live graph
              <select aria-label="Movement on the live graph" onChange={props.onMotion}>
                {motionChoices.map((choice) => (
                  <option key={choice.value} value={choice.value} selected={props.motion === choice.value}>
                    {choice.label}
                  </option>
                ))}
              </select>
            </label>
          </section>
          <section class="st-section" aria-labelledby="st-appearance">
            <h3 id="st-appearance">Theme and viewpoint</h3>
            <label>
              Theme
              <select aria-label="Theme" onChange={props.onTheme}>
                {themeChoices.map((choice) => (
                  <option key={choice.value} value={choice.value} selected={props.theme === choice.value}>
                    {choice.label}
                  </option>
                ))}
              </select>
            </label>
            <p>
              This Storm shows {props.boundaries} teams. Which machine you view from is set where Storm runs, and work
              teams never show on a home machine, so it is not a switch here.
            </p>
          </section>
          <section class="st-section" aria-labelledby="st-adapters">
            <h3 id="st-adapters">Outside tools</h3>
            <dl class="st-adapters">
              <dt>Board</dt>
              <dd>Storm's own tickets. No outside board is connected.</dd>
              <dt>Docs</dt>
              <dd>Storm's own pages. Nothing is synced.</dd>
              <dt>Chat</dt>
              <dd>Storm's own rooms. No outside chat is connected.</dd>
            </dl>
          </section>
        </section>
      ))
    )
  )
})
