import { Router } from "spar"
import type { View } from "spar"
import { stories } from "../catalog.ts"
import type { StoryPath } from "../catalog.ts"
import { Index, Missing } from "./Index.tsx"
import { AvatarStory } from "./pages/AvatarStory.tsx"
import { KeyPopupStory } from "./pages/KeyPopupStory.tsx"
import { PanelStory } from "./pages/PanelStory.tsx"
import { StoryParams } from "./StoryFrame.tsx"

const pages: Readonly<Record<StoryPath, View.Mountable<StoryParams>>> = {
  "/avatar": AvatarStory,
  "/panel": PanelStory,
  "/key-popup": KeyPopupStory
}

export const page = Router.outlet({
  routes: [
    Router.on(Router.route("/"), Index),
    ...stories.map((story) => Router.on(Router.route(story.path, StoryParams), pages[story.path]))
  ],
  otherwise: Missing
})
