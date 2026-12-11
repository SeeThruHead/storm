import { Option, Schema } from "effect"
import { Html } from "effect/ui/html"
import type { StoryPath } from "../catalog.ts"
import { Index, Missing } from "./Index.ts"
import { AvatarStory } from "./pages/AvatarStory.ts"
import { ChipStory } from "./pages/ChipStory.ts"
import { DialogStory } from "./pages/DialogStory.ts"
import { KeyPopupStory } from "./pages/KeyPopupStory.ts"
import { MessageBlocksStory } from "./pages/MessageBlocksStory.ts"
import { PanelStory } from "./pages/PanelStory.ts"
import { RailStory } from "./pages/RailStory.ts"
import { ScrollbarStory } from "./pages/ScrollbarStory.ts"
import { SliceEntryStory } from "./pages/SliceEntryStory.ts"
import { StatusDotStory } from "./pages/StatusDotStory.ts"
import { TeamCardStory } from "./pages/TeamCardStory.ts"
import { StoryMessage, StoryModel, firstSeen } from "./StoryFrame.ts"
import type { Story } from "./StoryFrame.ts"

const pages: Readonly<Record<StoryPath, Story>> = {
  "/avatar": AvatarStory,
  "/sidebar-entry": SliceEntryStory,
  "/team-card": TeamCardStory,
  "/chips": ChipStory,
  "/panel": PanelStory,
  "/dialog": DialogStory,
  "/scrollbar": ScrollbarStory,
  "/key-popup": KeyPopupStory,
  "/message-blocks": MessageBlocksStory,
  "/message-rail": RailStory,
  "/status-dot": StatusDotStory
}

const byPath: ReadonlyMap<string, Story> = new Map(Object.entries(pages))

export const Stories = Html.component({
  name: "Stories",
  props: Schema.Struct({ path: Schema.String }),
  model: StoryModel,
  message: StoryMessage
}).make({
  init: () => firstSeen,
  update: {
    Pressed: ($) => $.model,
    DialogOpened: ($) => $.evolve({ dialog: true }),
    DialogClosed: ($) => $.evolve({ dialog: false }),
    ToolToggled: ($, { tool }) =>
      tool === "open" ? $.evolve({ open: (now) => !now }) : $.evolve({ closed: (now) => !now }),
    Answered: ($, { option }) => $.evolve({ answer: option }),
    Stored: ($) => $.evolve({ stored: true }),
    Jumped: ($, { id }) => $.evolve({ jumpedTo: id })
  },
  view: (h, model) => {
    if (h.props.path === "/") return Index(h)

    return Option.match(Option.fromNullishOr(byPath.get(h.props.path)), {
      onNone: () => Missing(h, h.props.path),
      onSome: (story) => story(h, model)
    })
  }
})
