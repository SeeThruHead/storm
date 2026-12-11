import { Panel, PanelBody, PanelHead, PanelSub, PanelTools } from "@storm/design-system/components/Panel.ts"
import { StoryCase, StoryFrame } from "../StoryFrame.ts"
import type { Story } from "../StoryFrame.ts"

export const PanelStory: Story = (h) =>
  StoryFrame(h, {
    title: "Panel",
    children: [
      StoryCase(h, {
        title: "With a header, a note and tools",
        children: Panel(h, {
          label: "Board",
          children: [
            PanelHead(h, {
              title: "Board",
              children: [
                PanelSub(h, { children: "Storm, 3 open" }),
                PanelTools(h, { children: h.button.class("btn").attr("type", "button").children("New ticket") })
              ]
            }),
            PanelBody(h, { children: h.p.children("Tickets for the slice show here.") })
          ]
        })
      }),
      StoryCase(h, {
        title: "Header only",
        children: Panel(h, {
          label: "Timeline",
          children: [
            PanelHead(h, { title: "Timeline", children: PanelSub(h, { children: "Everything that happened today" }) }),
            PanelBody(h, { children: h.p.children("Nothing yet.") })
          ]
        })
      })
    ]
  })
