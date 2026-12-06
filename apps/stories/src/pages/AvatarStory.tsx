import { View } from "spar"
import { Avatar } from "@storm/design-system/components/Avatar.tsx"
import { faces } from "@storm/design-system/samples.ts"
import { StoryCase, StoryFrame, StoryParams } from "../StoryFrame.tsx"

export const AvatarStory = View.make("AvatarStory", StoryParams.fields, ({ theme }) => (
  <StoryFrame title="Avatar" theme={theme ?? "dark"}>
    <StoryCase title="Characters from each slice's set">
      <Avatar face={faces.stormSlice} size={32} />
      <Avatar face={faces.stormLead} size={32} />
      <Avatar face={faces.homelab} size={32} />
      <Avatar face={faces.media} size={32} />
    </StoryCase>
    <StoryCase title="Sizes">
      <Avatar face={faces.stormPm} size={20} />
      <Avatar face={faces.stormPm} size={24} />
      <Avatar face={faces.stormPm} size={32} />
      <Avatar face={faces.stormPm} size={48} />
    </StoryCase>
    <StoryCase title="Without a character">
      <Avatar face={faces.unknown} size={32} />
      <Avatar face={faces.shane} size={32} />
      <Avatar face={faces.person} size={32} />
    </StoryCase>
  </StoryFrame>
))
