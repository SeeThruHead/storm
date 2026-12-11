import { Chip } from "@storm/design-system/components/Chip.ts"
import { FilterChips } from "@storm/design-system/components/FilterChips.ts"
import { kindChoices } from "@storm/design-system/samples.ts"
import { StoryCase, StoryFrame, StoryMessage } from "../StoryFrame.ts"
import type { Story } from "../StoryFrame.ts"

const pressed = () => StoryMessage.Pressed()

export const ChipStory: Story = (h) =>
  StoryFrame(h, {
    title: "Chips",
    children: [
      StoryCase(h, {
        title: "Every tone",
        children: [
          Chip(h, { tone: "plain", children: "3 open" }),
          Chip(h, { tone: "accent", children: "review" }),
          Chip(h, { tone: "done", children: "merged" }),
          Chip(h, { tone: "blocked", children: "blocked" })
        ]
      }),
      StoryCase(h, {
        title: "Filter chips, first choice on",
        children: FilterChips(h, { label: "Kind", choices: kindChoices, current: "all", onPick: pressed })
      }),
      StoryCase(h, {
        title: "Filter chips, a later choice on",
        children: FilterChips(h, { label: "Kind, tools", choices: kindChoices, current: "tools", onPick: pressed })
      })
    ]
  })
