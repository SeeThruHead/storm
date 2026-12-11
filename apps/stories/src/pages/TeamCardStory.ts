import { Avatar } from "@storm/design-system/components/Avatar.ts"
import type { Face } from "@storm/design-system/components/Avatar.ts"
import type { AgentState } from "@storm/design-system/components/Status.ts"
import {
  CardDoing,
  CardText,
  CardTop,
  CardWork,
  Machine,
  Server,
  Stage,
  TeamCard
} from "@storm/design-system/components/TeamCard.ts"
import type { StageTone } from "@storm/design-system/components/TeamCard.ts"
import { faces } from "@storm/design-system/samples.ts"
import type { Html } from "effect/ui/html"
import { StoryCase, StoryFrame, StoryMessage } from "../StoryFrame.ts"
import type { Story } from "../StoryFrame.ts"

type Sample = {
  readonly face: Face
  readonly name: string
  readonly time: string
  readonly state: AgentState
  readonly doing: string
  readonly machine: string
  readonly offline: boolean
  readonly stage: { readonly tone: StageTone; readonly words: string } | null
  readonly port: number | null
  readonly work: string | null
}

const samples: ReadonlyArray<Sample> = [
  {
    face: faces.stormLead,
    name: "storm-lead",
    time: "1h 4m",
    state: "working",
    doing: "Reviewing the design system PR",
    machine: "STHDEV",
    offline: false,
    stage: { tone: "moving", words: "review" },
    port: null,
    work: "PR 3 sk/client-design-system"
  },
  {
    face: faces.worker,
    name: "storm-worker-1",
    time: "12m",
    state: "churning",
    doing: "Running the stories in Chromium",
    machine: "STHDEV",
    offline: false,
    stage: { tone: "merged", words: "merged" },
    port: 4310,
    work: "PR 2 sk/client-foundation"
  },
  {
    face: faces.stormPm,
    name: "storm-pm",
    time: "3h",
    state: "asleep",
    doing: "Waiting for a ticket to groom",
    machine: "Mac mini",
    offline: false,
    stage: null,
    port: null,
    work: "main"
  },
  {
    face: faces.unknown,
    name: "wt-checkout-retry",
    time: "",
    state: "unreachable",
    doing: "Lost contact with the machine",
    machine: "STHBAZZ",
    offline: true,
    stage: { tone: "failed", words: "checks failed" },
    port: null,
    work: "PR 41 sk/checkout-retry"
  },
  {
    face: faces.homelab,
    name: "homelab-ops",
    time: "",
    state: "none",
    doing: "Not started",
    machine: "ubuntu-docker",
    offline: false,
    stage: null,
    port: null,
    work: null
  }
]

const SampleCard = (h: Html.H<StoryMessage>, sample: Sample) =>
  TeamCard(h, {
    picked: sample.name === "storm-lead",
    onPick: StoryMessage.Pressed(),
    children: [
      Avatar(h, { face: sample.face, size: 32 }),
      CardTop(h, { name: sample.name, time: sample.time }),
      CardDoing(h, { state: sample.state, children: sample.doing }),
      CardWork(h, {
        children: [
          Machine(h, { name: sample.machine, offline: sample.offline }),
          sample.stage === null ? null : Stage(h, { tone: sample.stage.tone, children: sample.stage.words }),
          sample.port === null ? null : Server(h, { port: sample.port }),
          sample.work === null ? null : CardText(h, { children: sample.work })
        ]
      })
    ]
  }).key(sample.name)

export const TeamCardStory: Story = (h) =>
  StoryFrame(h, {
    title: "Team card",
    children: StoryCase(h, {
      title: "Picked, working, asleep, unreachable and not started",
      children: samples.map((sample) => SampleCard(h, sample))
    })
  })
