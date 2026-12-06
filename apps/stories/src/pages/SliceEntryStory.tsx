import { Effect } from "effect"
import { compose, withProps } from "spar"
import { Avatar } from "@storm/design-system/components/Avatar.tsx"
import {
  SliceEntry,
  SliceHead,
  SliceHeads,
  SliceNew,
  SliceNow,
  SliceRoll,
  SliceTop
} from "@storm/design-system/components/SliceEntry.tsx"
import { faces } from "@storm/design-system/samples.ts"
import { StoryCase, StoryFrame, StoryParams } from "../StoryFrame.tsx"

export const SliceEntryStory = compose(withProps(StoryParams.fields))((props) => (
  <StoryFrame title="Sidebar entry" theme={props.theme ?? "dark"}>
    <StoryCase title="Current, idle, new and unreachable">
      <nav class="story-sidebar" aria-label="Slices">
        <SliceEntry current={true} onSelect={Effect.void}>
          <Avatar face={faces.stormSlice} size={32} />
          <SliceTop name="Storm">
            <SliceHeads>
              <SliceHead running={true}>
                <Avatar face={faces.stormLead} size={16} />
              </SliceHead>
              <SliceHead running={true}>
                <Avatar face={faces.worker} size={16} />
              </SliceHead>
              <SliceHead running={false}>
                <Avatar face={faces.stormPm} size={16} />
              </SliceHead>
            </SliceHeads>
          </SliceTop>
          <SliceRoll state="working">2 running</SliceRoll>
          <SliceNow>STHDEV, Mac mini</SliceNow>
        </SliceEntry>
        <SliceEntry current={false} onSelect={Effect.void}>
          <Avatar face={faces.homelab} size={32} />
          <SliceTop name="Homelab" />
          <SliceRoll state="asleep">0 running</SliceRoll>
          <SliceNow>ubuntu-docker</SliceNow>
        </SliceEntry>
        <SliceEntry current={false} onSelect={Effect.void}>
          <Avatar face={faces.media} size={32} />
          <SliceTop name="Media">
            <SliceNew />
          </SliceTop>
          <SliceRoll state="starting">1 running, 1 unreachable</SliceRoll>
          <SliceNow>STHBAZZ, unraid</SliceNow>
        </SliceEntry>
      </nav>
    </StoryCase>
  </StoryFrame>
))
