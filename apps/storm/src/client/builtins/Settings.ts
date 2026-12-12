import { Node } from "@storm/graph/Definition.ts"
import { Motion, Theme } from "@storm/identity/Preference.ts"
import { NodeName } from "@storm/kernel/Ids.ts"
import type { Choice } from "@storm/design-system/components/FilterChips.ts"
import { Schema } from "effect"
import { Html } from "effect/ui/html"
import { Placed, register } from "../shell/Component.ts"
import { LiveRead } from "../shell/Live.ts"
import type { LiveState } from "../shell/Live.ts"
import { setPreferences } from "../shell/PreferencesCommands.ts"
import { Asking, ask, ran } from "../shell/Run.ts"
import { chooseProcess, saveMapping } from "../shell/SettingsCommands.ts"
import { asChoices, boundariesShown, defaultProcess, fieldName, notPlaced, ruleText } from "../shell/SettingsRows.ts"

type H = Html.H<Asking>

const motionChoices: ReadonlyArray<Choice<Motion>> = [
  { value: "device", label: "Follow this device's setting" },
  { value: "reduce", label: "Always reduce movement" },
  { value: "full", label: "Always show movement" }
]

const themeChoices: ReadonlyArray<Choice<Theme>> = [
  { value: "dark", label: "Dark" },
  { value: "light", label: "Light" }
]

const isTheme = Schema.is(Theme)

const isMotion = Schema.is(Motion)

type Area = "sidebar" | "strip"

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
      ? [{ name: NodeName.make(name), display: node.display, process: node.process ?? defaultProcess }]
      : []
  )

const processChoices = (state: LiveState): ReadonlyArray<Choice> => [
  { value: defaultProcess, label: "the default" },
  ...Object.values(state.processes.known).map((process) => ({ value: process.name, label: process.display }))
]

const boundariesLine = (state: LiveState): string => {
  const shown = boundariesShown(state.graph)

  return shown.length === 0 ? "none yet" : shown.join(" and ")
}

const Options = (h: H, { choices, current }: { readonly choices: ReadonlyArray<Choice>; readonly current: string }) =>
  choices.map((choice) =>
    h.option
      .key(choice.value)
      .attr("value", choice.value)
      .attr("selected", current === choice.value ? "" : undefined)
      .children(choice.label)
  )

const PlacementSelect = (h: H, { row, area }: { readonly row: RuleRow; readonly area: Area }) =>
  h.select
    .attrs({ name: fieldName(row.index, area), "aria-label": `${row.text}: ${area}` })
    .children(Options(h, { choices: asChoices, current: row[area] }))

const Rule = (h: H, row: RuleRow) =>
  h.div
    .key(row.key)
    .class("st-rule")
    .children(
      h.span.class("st-rule-text").children(row.text),
      h.label.children("in the sidebar as", PlacementSelect(h, { row, area: "sidebar" })),
      h.label.children("on the strip as", PlacementSelect(h, { row, area: "strip" }))
    )

const section = (h: H, id: string) => h.section.class("st-section").attr("aria-labelledby", id)

const heading = (h: H, { id, title }: { readonly id: string; readonly title: string }) =>
  h.h3.attr("id", id).children(title)

const Mapping = (h: H, state: LiveState) =>
  section(h, "st-mapping").children(
    heading(h, { id: "st-mapping", title: "Mapping" }),
    h.p
      .class("muted")
      .children("Where each part of the graph shows on the screen. The first rule that fits a node places it."),
    h.form
      .class("st-rules")
      .attr("aria-label", "Mapping rules")
      .on("submit", ({ fields }) => ask(saveMapping, { fields }), { preventDefault: true })
      .children(
        ruleRows(state).map((row) => Rule(h, row)),
        h.div
          .class("ge-form-foot")
          .children(h.button.attrs({ type: "submit", class: "btn primary" }).children("Save the mapping"))
      )
  )

const ProcessTable = (h: H, state: LiveState) =>
  h.table
    .class("st-table")
    .children(
      h.thead.children(
        h.tr.children(
          ["Process", "Roles", "Board"].map((column) => h.th.key(column).attr("scope", "col").children(column))
        )
      ),
      h.tbody.children(
        processRows(state).map((row) =>
          h.tr.key(row.name).children(h.td.children(row.display), h.td.children(row.roles), h.td.children(row.board))
        )
      )
    )

const TeamProcess = (h: H, { row, choices }: { readonly row: TeamRow; readonly choices: ReadonlyArray<Choice> }) =>
  h.li.key(row.name).children(
    h.label.children(
      `${row.display} runs`,
      h.select
        .attr("aria-label", `Process for ${row.display}`)
        .on("change", ({ value }) => ask(chooseProcess, { team: row.name, process: value }))
        .children(Options(h, { choices, current: row.process }))
    )
  )

const Processes = (h: H, state: LiveState) =>
  section(h, "st-processes").children(
    heading(h, { id: "st-processes", title: "Processes" }),
    ProcessTable(h, state),
    h.ul
      .class("st-teams")
      .attr("aria-label", "The process each team runs")
      .children(teamRows(state).map((row) => TeamProcess(h, { row, choices: processChoices(state) })))
  )

const Widgets = (h: H, state: LiveState) =>
  section(h, "st-widgets").children(
    heading(h, { id: "st-widgets", title: "Widgets" }),
    h.label.class("st-check").children(
      h.input
        .attr("type", "checkbox")
        .checked(state.viewer.performance)
        .on("change", ({ checked }) => ask(setPreferences, { preferences: { performance: checked } })),
      "Show performance numbers"
    ),
    h.label.children(
      "Movement on the live graph",
      h.select
        .attr("aria-label", "Movement on the live graph")
        .on("change", ({ value }) =>
          isMotion(value) ? ask(setPreferences, { preferences: { motion: value } }) : undefined
        )
        .children(Options(h, { choices: motionChoices, current: state.viewer.motion }))
    )
  )

const Appearance = (h: H, state: LiveState) =>
  section(h, "st-appearance").children(
    heading(h, { id: "st-appearance", title: "Theme and viewpoint" }),
    h.label.children(
      "Theme",
      h.select
        .attr("aria-label", "Theme")
        .on("change", ({ value }) =>
          isTheme(value) ? ask(setPreferences, { preferences: { theme: value } }) : undefined
        )
        .children(Options(h, { choices: themeChoices, current: state.viewer.theme }))
    ),
    h.p.children(
      `This Storm shows ${boundariesLine(state)} teams. Which machine you view from is set where Storm runs, and work teams never show on a home machine, so it is not a switch here.`
    )
  )

const adapters = [
  { name: "Board", note: "Storm's own tickets. No outside board is connected." },
  { name: "Docs", note: "Storm's own pages. Nothing is synced." },
  { name: "Chat", note: "Storm's own rooms. No outside chat is connected." }
]

const Adapters = (h: H) =>
  section(h, "st-adapters").children(
    heading(h, { id: "st-adapters", title: "Outside tools" }),
    h.dl
      .class("st-adapters")
      .children(
        adapters.flatMap((adapter) => [
          h.dt.key(`${adapter.name} name`).children(adapter.name),
          h.dd.key(`${adapter.name} note`).children(adapter.note)
        ])
      )
  )

export const Settings = Html.component({
  name: "Settings",
  props: Placed,
  model: Schema.Null,
  message: Asking,
  reads: { live: LiveRead }
}).make({
  init: () => null,
  update: { Asked: ($, request) => $.run(ran(request)) },
  view: (h) => {
    const state = h.reads.live

    return h.section
      .class("stage-area settings")
      .attr("aria-label", "Settings")
      .children(
        h.h2.children("Settings"),
        h.p.class("ge-notice").attr("role", "status").children(state.viewer.editor.notice),
        Mapping(h, state),
        Processes(h, state),
        Widgets(h, state),
        Appearance(h, state),
        Adapters(h)
      )
  }
})

export const settings = register("storm/settings", Settings)
