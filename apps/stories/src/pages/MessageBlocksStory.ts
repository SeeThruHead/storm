import {
  DiffBlock,
  ImageBlock,
  PlanBlock,
  QuestionBlock,
  SecretBlock,
  TermLines,
  ToolCard
} from "@storm/design-system/components/Blocks.ts"
import { Face } from "@storm/design-system/components/Avatar.ts"
import { Message } from "@storm/design-system/components/Message.ts"
import type { Html } from "effect/ui/html"
import { StoryCase, StoryFrame, StoryMessage } from "../StoryFrame.ts"
import type { Story } from "../StoryFrame.ts"

const lead = Face.cases.Sprite.make({ sprite: "cut", who: "storm-lead" })

const me = Face.cases.Me.make({})

const bars = [1.6, 1.5, 1.7, 1.4, 1.5, 1.6, 1.4, 1.5, 2.6, 1.5, 1.4, 1.41].map((seconds, at) => ({ at, seconds }))

const slowest = 8

const question = "Merge PR 15 now, or wait for the redelivery cap?"

const Chart = (h: Html.H<StoryMessage>) =>
  h.svg
    .attrs({
      viewBox: "0 0 720 300",
      role: "img",
      "aria-label": "Bar chart of primitives test durations over the last 12 runs"
    })
    .children(
      h.rect.attrs({ width: "720", height: "300", fill: "var(--surface)" }),
      bars.map((bar) =>
        h.rect.key(String(bar.at)).attrs({
          x: String(60 + bar.at * 52),
          y: String(270 - bar.seconds * 90),
          width: "34",
          height: String(bar.seconds * 90),
          rx: "3",
          fill: bar.at === slowest ? "var(--blocked)" : "var(--accent)"
        })
      )
    )

const answered = (option: string) => StoryMessage.Answered({ option })

const asking = {
  face: lead,
  who: "storm-lead",
  request: "needs a Gitea token to open the pull request.",
  name: "GITEA_TOKEN",
  path: "shared/gitea/token",
  onStore: () => StoryMessage.Stored()
}

export const MessageBlocksStory: Story = (h, model) =>
  StoryFrame(h, {
    title: "Message blocks",
    children: [
      StoryCase(h, {
        title: "Text",
        children: [
          Message(h, {
            face: me,
            who: "Shane",
            time: "10:42",
            children: "Can the queue hold an item for its taker instead of dropping it?"
          }),
          Message(h, {
            face: lead,
            who: "storm-lead",
            time: "10:43",
            children: "Yes. A take turns a waiting entry into a held one and never removes it."
          })
        ]
      }),
      StoryCase(h, {
        title: "Tool card, open and closed",
        children: [
          ToolCard(h, {
            tool: "Bash",
            summary: "bun run moon run primitives:test",
            state: "done",
            open: model.open,
            onToggle: StoryMessage.ToolToggled({ tool: "open" }),
            children: TermLines(h, {
              lines: [
                { tone: "dim", text: "$ vitest run" },
                { tone: "ok", text: "  pass  Queue.test.ts (6 tests)" },
                { tone: "bad", text: "  fail  Replay.test.ts > replays in order" },
                { tone: "plain", text: "  Tests  1 failed | 41 passed" }
              ]
            })
          }),
          ToolCard(h, {
            tool: "Read",
            summary: "AGENTS.md",
            state: "running",
            open: model.closed,
            onToggle: StoryMessage.ToolToggled({ tool: "closed" }),
            children: TermLines(h, { lines: [{ tone: "dim", text: "Read 212 lines" }] })
          })
        ]
      }),
      StoryCase(h, {
        title: "Diff",
        children: DiffBlock(h, {
          file: "packages/primitives/src/Queue.ts",
          lines: [
            { kind: "hunk", text: "@@ -12,6 +12,8 @@ export const take" },
            { kind: "same", text: "  const entry = waiting.at(0)" },
            { kind: "del", text: "  return remove(queue, entry)" },
            { kind: "add", text: "  const held = { ...entry, by, takenAt }" },
            { kind: "add", text: "  return replace(queue, entry, held)" },
            { kind: "same", text: "}" }
          ]
        })
      }),
      StoryCase(h, {
        title: "Plan",
        children: PlanBlock(h, {
          title: "Queue node",
          items: [
            { done: true, text: "Items enqueued as facts" },
            { done: true, text: "Each item claimed once" },
            { done: false, text: "A taken item stays, held by its taker" }
          ]
        })
      }),
      StoryCase(h, {
        title: "Question, waiting and answered",
        children: [
          QuestionBlock(h, {
            face: lead,
            who: "storm-lead",
            question,
            options: ["Merge it", "Wait"],
            answer: model.answer,
            armed: model.closed,
            onAnswer: answered
          }),
          QuestionBlock(h, {
            face: lead,
            who: "storm-lead",
            question,
            options: ["Merge it", "Wait"],
            answer: "Merge it",
            armed: model.closed,
            onAnswer: answered
          })
        ]
      }),
      StoryCase(h, {
        title: "Secret prompt, asking and stored",
        children: [SecretBlock(h, { ...asking, stored: model.stored }), SecretBlock(h, { ...asking, stored: true })]
      }),
      StoryCase(h, {
        title: "Inline image",
        children: ImageBlock(h, {
          caption: "primitives:test, last 12 runs",
          onOpen: StoryMessage.Pressed(),
          children: Chart(h)
        })
      })
    ]
  })
