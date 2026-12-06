import { Effect, Schema } from "effect"
import { Reactive, UiState, compose, withProps } from "spar"
import { MessageRail } from "@storm/design-system/components/Rail.tsx"
import type { RailItem } from "@storm/design-system/components/Rail.tsx"
import { StoryCase, StoryFrame } from "../StoryFrame.tsx"

const few: ReadonlyArray<RailItem> = [
  {
    id: "p1",
    label: "Can the queue hold an item for its taker?",
    reply: "Yes, a take turns a waiting entry into a held one."
  },
  { id: "p2", label: "Run the primitives tests", reply: "41 pass, one replay test fails on order." },
  { id: "p3", label: "Fix the replay order", reply: "" }
]

const many: ReadonlyArray<RailItem> = Array.from({ length: 48 }, (_, at) => ({
  id: `m${at}`,
  label: `Prompt ${at + 1}`,
  reply: at % 3 === 0 ? `Reply to prompt ${at + 1}` : ""
}))

export const RailStory = compose(
  withProps({}),
  Effect.fn("RailStory.make")(function* () {
    const active = yield* UiState.make("active", Schema.NullOr(Schema.String), null)
    return { active, onJump: (id: string) => UiState.set(active, id) }
  })
)((props) => (
  <StoryFrame title="Message rail">
    <StoryCase title="Three prompts, the latest current">
      <div class="story-rail">
        <MessageRail items={Reactive.succeed(few)} active={props.active} onJump={props.onJump} />
      </div>
    </StoryCase>
    <StoryCase title="Forty-eight prompts, thinned to twenty ticks">
      <div class="story-rail">
        <MessageRail items={Reactive.succeed(many)} active={Reactive.succeed("m20")} onJump={props.onJump} />
      </div>
    </StoryCase>
  </StoryFrame>
))
