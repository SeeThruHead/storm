import { Router } from "spar"
import type { View } from "spar"
import { stories } from "../catalog.ts"
import type { StoryPath } from "../catalog.ts"
import { Index, Missing } from "./Index.tsx"
import { AvatarStory } from "./pages/AvatarStory.tsx"
import { ChipStory } from "./pages/ChipStory.tsx"
import { DialogStory } from "./pages/DialogStory.tsx"
import { KeyPopupStory } from "./pages/KeyPopupStory.tsx"
import { MessageBlocksStory } from "./pages/MessageBlocksStory.tsx"
import { PanelStory } from "./pages/PanelStory.tsx"
import { RailStory } from "./pages/RailStory.tsx"
import { ScrollbarStory } from "./pages/ScrollbarStory.tsx"
import { SliceEntryStory } from "./pages/SliceEntryStory.tsx"
import { StatusDotStory } from "./pages/StatusDotStory.tsx"
import { TeamCardStory } from "./pages/TeamCardStory.tsx"

const pages: Readonly<Record<StoryPath, View.Mountable<{}>>> = {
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

export const page = Router.outlet({
  routes: [
    Router.on(Router.route("/"), Index),
    ...stories.map((story) => Router.on(Router.route(story.path), pages[story.path]))
  ],
  otherwise: Missing
})
