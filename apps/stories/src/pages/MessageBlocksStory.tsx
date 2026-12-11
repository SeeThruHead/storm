import { Effect, Schema } from "effect"
import { UiState, View } from "spar"
import {
  DiffBlock,
  ImageBlock,
  PlanBlock,
  QuestionBlock,
  SecretBlock,
  TermLines,
  ToolCard
} from "@storm/design-system/components/Blocks.tsx"
import { Face } from "@storm/design-system/components/Avatar.tsx"
import { Message } from "@storm/design-system/components/Message.tsx"
import { StoryCase, StoryFrame } from "../StoryFrame.tsx"

const lead = Face.cases.Sprite.make({ sprite: "cut", who: "storm-lead" })

const me = Face.cases.Me.make({})

const bars = [1.6, 1.5, 1.7, 1.4, 1.5, 1.6, 1.4, 1.5, 2.6, 1.5, 1.4, 1.41].map((seconds, at) => ({ at, seconds }))

const Chart = () => (
  <svg viewBox="0 0 720 300" role="img" aria-label="Bar chart of primitives test durations over the last 12 runs">
    <rect width="720" height="300" fill="var(--surface)" />
    {bars.map((bar) => (
      <rect
        key={bar.at}
        x={String(60 + bar.at * 52)}
        y={String(270 - bar.seconds * 90)}
        width="34"
        height={String(bar.seconds * 90)}
        rx="3"
        fill={bar.at === 8 ? "var(--blocked)" : "var(--accent)"}
      />
    ))}
  </svg>
)

export const MessageBlocksStory = Effect.fn("MessageBlocksStory")(
  function* () {
    const open = yield* UiState.make("open", Schema.Boolean, true)
    const closed = yield* UiState.make("closed", Schema.Boolean, false)
    const answer = yield* UiState.make("answer", Schema.NullOr(Schema.String), null)
    const answered = yield* UiState.make("answered", Schema.NullOr(Schema.String), "Merge it")
    const stored = yield* UiState.make("stored", Schema.Boolean, false)
    const keptSecret = yield* UiState.make("keptSecret", Schema.Boolean, true)

    return {
      open: UiState.value(open),
      closed: UiState.value(closed),
      answer: UiState.value(answer),
      answered: UiState.value(answered),
      stored: UiState.value(stored),
      keptSecret: UiState.value(keptSecret),
      onToggleOpen: UiState.update(open, (now: boolean) => !now),
      onToggleClosed: UiState.update(closed, (now: boolean) => !now),
      onAnswer: (option: string) => UiState.set(answer, option),
      onStore: () => UiState.set(stored, true)
    }
  },
  Effect.map(
    View.of((props) => (
      <StoryFrame title="Message blocks">
        <StoryCase title="Text">
          <Message face={me} who="Shane" time="10:42">
            Can the queue hold an item for its taker instead of dropping it?
          </Message>
          <Message face={lead} who="storm-lead" time="10:43">
            Yes. A take turns a waiting entry into a held one and never removes it.
          </Message>
        </StoryCase>
        <StoryCase title="Tool card, open and closed">
          <ToolCard
            tool="Bash"
            summary="bun run moon run primitives:test"
            state="done"
            open={props.open}
            onToggle={props.onToggleOpen}
          >
            <TermLines
              lines={[
                { tone: "dim", text: "$ vitest run" },
                { tone: "ok", text: "  pass  Queue.test.ts (6 tests)" },
                { tone: "bad", text: "  fail  Replay.test.ts > replays in order" },
                { tone: "plain", text: "  Tests  1 failed | 41 passed" }
              ]}
            />
          </ToolCard>
          <ToolCard tool="Read" summary="AGENTS.md" state="running" open={props.closed} onToggle={props.onToggleClosed}>
            <TermLines lines={[{ tone: "dim", text: "Read 212 lines" }]} />
          </ToolCard>
        </StoryCase>
        <StoryCase title="Diff">
          <DiffBlock
            file="packages/primitives/src/Queue.ts"
            lines={[
              { kind: "hunk", text: "@@ -12,6 +12,8 @@ export const take" },
              { kind: "same", text: "  const entry = waiting.at(0)" },
              { kind: "del", text: "  return remove(queue, entry)" },
              { kind: "add", text: "  const held = { ...entry, by, takenAt }" },
              { kind: "add", text: "  return replace(queue, entry, held)" },
              { kind: "same", text: "}" }
            ]}
          />
        </StoryCase>
        <StoryCase title="Plan">
          <PlanBlock
            title="Queue node"
            items={[
              { done: true, text: "Items enqueued as facts" },
              { done: true, text: "Each item claimed once" },
              { done: false, text: "A taken item stays, held by its taker" }
            ]}
          />
        </StoryCase>
        <StoryCase title="Question, waiting and answered">
          <QuestionBlock
            face={lead}
            who="storm-lead"
            question="Merge PR 15 now, or wait for the redelivery cap?"
            options={["Merge it", "Wait"]}
            answer={props.answer}
            armed={props.closed}
            onAnswer={props.onAnswer}
          />
          <QuestionBlock
            face={lead}
            who="storm-lead"
            question="Merge PR 15 now, or wait for the redelivery cap?"
            options={["Merge it", "Wait"]}
            answer={props.answered}
            armed={props.closed}
            onAnswer={props.onAnswer}
          />
        </StoryCase>
        <StoryCase title="Secret prompt, asking and stored">
          <SecretBlock
            face={lead}
            who="storm-lead"
            request="needs a Gitea token to open the pull request."
            name="GITEA_TOKEN"
            path="shared/gitea/token"
            stored={props.stored}
            onStore={props.onStore}
          />
          <SecretBlock
            face={lead}
            who="storm-lead"
            request="needs a Gitea token to open the pull request."
            name="GITEA_TOKEN"
            path="shared/gitea/token"
            stored={props.keptSecret}
            onStore={props.onStore}
          />
        </StoryCase>
        <StoryCase title="Inline image">
          <ImageBlock caption="primitives:test, last 12 runs" onOpen={Effect.void}>
            <Chart />
          </ImageBlock>
        </StoryCase>
      </StoryFrame>
    ))
  )
)
