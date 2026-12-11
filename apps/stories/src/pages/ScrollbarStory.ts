import { Panel, PanelBody, PanelHead, PanelSub } from "@storm/design-system/components/Panel.ts"
import { StoryCase, StoryFrame } from "../StoryFrame.ts"
import type { Story } from "../StoryFrame.ts"

const lines = Array.from({ length: 40 }, (_, at) => `Line ${at + 1} of the transcript`).join("\n")

const wide = "A long line that runs past the edge of its box, so the sideways scrollbar shows as well. ".repeat(4)

export const ScrollbarStory: Story = (h) =>
  StoryFrame(h, {
    title: "Scrollbar",
    children: StoryCase(h, {
      title: "Always visible, both directions",
      children: Panel(h, {
        label: "Transcript",
        children: [
          PanelHead(h, { title: "Transcript", children: PanelSub(h, { children: "40 lines" }) }),
          PanelBody(h, {
            children: [
              h.pre.class("story-scroll").attrs({ tabindex: "0", "aria-label": "Transcript lines" }).children(lines),
              h.pre.class("story-scroll wide").attrs({ tabindex: "0", "aria-label": "A wide line" }).children(wide)
            ]
          })
        ]
      })
    })
  })
