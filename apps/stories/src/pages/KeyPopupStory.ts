import { KeyPopup } from "@storm/design-system/components/KeyPopup.ts"
import { ctrlAKeys } from "@storm/design-system/samples.ts"
import { StoryCase, StoryFrame, StoryMessage } from "../StoryFrame.ts"
import type { Story } from "../StoryFrame.ts"

export const KeyPopupStory: Story = (h) =>
  StoryFrame(h, {
    title: "Key popup",
    children: StoryCase(h, {
      title: "Ctrl+A, waiting for the next key",
      children: KeyPopup(h, { prefix: "Ctrl+A", groups: ctrlAKeys, onKey: () => StoryMessage.Pressed() })
    })
  })
