import { Avatar } from "@storm/design-system/components/Avatar.ts"
import { faces } from "@storm/design-system/samples.ts"
import { StoryCase, StoryFrame } from "../StoryFrame.ts"
import type { Story } from "../StoryFrame.ts"

export const AvatarStory: Story = (h) =>
  StoryFrame(h, {
    title: "Avatar",
    children: [
      StoryCase(h, {
        title: "Characters from each slice's set",
        children: [faces.stormSlice, faces.stormLead, faces.homelab, faces.media].map((face) =>
          Avatar(h, { face, size: 32 })
        )
      }),
      StoryCase(h, {
        title: "Sizes",
        children: [20, 24, 32, 48].map((size) => Avatar(h, { face: faces.stormPm, size }))
      }),
      StoryCase(h, {
        title: "Without a character",
        children: [faces.unknown, faces.shane, faces.person].map((face) => Avatar(h, { face, size: 32 }))
      })
    ]
  })
