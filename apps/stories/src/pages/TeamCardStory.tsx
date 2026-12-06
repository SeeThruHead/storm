import { Effect } from "effect"
import { compose, withProps } from "spar"
import { Avatar } from "@storm/design-system/components/Avatar.tsx"
import {
  CardDoing,
  CardText,
  CardTop,
  CardWork,
  Machine,
  Server,
  Stage,
  TeamCard
} from "@storm/design-system/components/TeamCard.tsx"
import { faces } from "@storm/design-system/samples.ts"
import { StoryCase, StoryFrame, StoryParams } from "../StoryFrame.tsx"

export const TeamCardStory = compose(withProps(StoryParams.fields))((props) => (
  <StoryFrame title="Team card" theme={props.theme ?? "dark"}>
    <StoryCase title="Picked, working, asleep, unreachable and not started">
      <TeamCard picked={true} onPick={Effect.void}>
        <Avatar face={faces.stormLead} size={32} />
        <CardTop name="storm-lead" time="1h 4m" />
        <CardDoing state="working">Reviewing the design system PR</CardDoing>
        <CardWork>
          <Machine name="STHDEV" offline={false} />
          <Stage tone="moving">review</Stage>
          <CardText>PR 3 sk/client-design-system</CardText>
        </CardWork>
      </TeamCard>
      <TeamCard picked={false} onPick={Effect.void}>
        <Avatar face={faces.worker} size={32} />
        <CardTop name="storm-worker-1" time="12m" />
        <CardDoing state="churning">Running the stories in Chromium</CardDoing>
        <CardWork>
          <Machine name="STHDEV" offline={false} />
          <Stage tone="merged">merged</Stage>
          <Server port={4310} />
          <CardText>PR 2 sk/client-foundation</CardText>
        </CardWork>
      </TeamCard>
      <TeamCard picked={false} onPick={Effect.void}>
        <Avatar face={faces.stormPm} size={32} />
        <CardTop name="storm-pm" time="3h" />
        <CardDoing state="asleep">Waiting for a ticket to groom</CardDoing>
        <CardWork>
          <Machine name="Mac mini" offline={false} />
          <CardText>main</CardText>
        </CardWork>
      </TeamCard>
      <TeamCard picked={false} onPick={Effect.void}>
        <Avatar face={faces.unknown} size={32} />
        <CardTop name="wt-checkout-retry" time="" />
        <CardDoing state="unreachable">Lost contact with the machine</CardDoing>
        <CardWork>
          <Machine name="STHBAZZ" offline={true} />
          <Stage tone="failed">checks failed</Stage>
          <CardText>PR 41 sk/checkout-retry</CardText>
        </CardWork>
      </TeamCard>
      <TeamCard picked={false} onPick={Effect.void}>
        <Avatar face={faces.homelab} size={32} />
        <CardTop name="homelab-ops" time="" />
        <CardDoing state="none">Not started</CardDoing>
        <CardWork>
          <Machine name="ubuntu-docker" offline={false} />
        </CardWork>
      </TeamCard>
    </StoryCase>
  </StoryFrame>
))
