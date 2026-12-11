import { Dialog, DialogFoot } from "@storm/design-system/components/Dialog.ts"
import { StoryCase, StoryFrame, StoryMessage } from "../StoryFrame.ts"
import type { Story } from "../StoryFrame.ts"

const closed = StoryMessage.DialogClosed()

export const DialogStory: Story = (h, model) =>
  StoryFrame(h, {
    title: "Dialog",
    children: StoryCase(h, {
      title: "Open over the page; Escape or a button closes it",
      children: [
        h.button
          .class("btn")
          .attr("type", "button")
          .on("click", StoryMessage.DialogOpened())
          .children("Open the dialog"),
        model.dialog
          ? Dialog(h, {
              title: "Rename the slice",
              onClose: closed,
              children: [
                h.p.children("The name shows in the sidebar and on every card in the slice."),
                DialogFoot(h, {
                  children: [
                    h.button.class("btn").attr("type", "button").on("click", closed).children("Cancel"),
                    h.button.class("btn primary").attr("type", "button").on("click", closed).children("Rename")
                  ]
                })
              ]
            })
          : null
      ]
    })
  })
