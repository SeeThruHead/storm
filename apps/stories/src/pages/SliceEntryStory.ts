import { Avatar } from "@storm/design-system/components/Avatar.ts"
import {
  SliceEntry,
  SliceHead,
  SliceHeads,
  SliceNew,
  SliceNow,
  SliceRoll,
  SliceTop
} from "@storm/design-system/components/SliceEntry.ts"
import { faces } from "@storm/design-system/samples.ts"
import { StoryCase, StoryFrame, StoryMessage } from "../StoryFrame.ts"
import type { Story } from "../StoryFrame.ts"

const pressed = StoryMessage.Pressed()

export const SliceEntryStory: Story = (h) =>
  StoryFrame(h, {
    title: "Sidebar entry",
    children: StoryCase(h, {
      title: "Current, idle, new and unreachable",
      children: h.nav
        .class("story-sidebar")
        .attr("aria-label", "Slices")
        .children(
          SliceEntry(h, {
            current: true,
            onSelect: pressed,
            children: [
              Avatar(h, { face: faces.stormSlice, size: 32 }),
              SliceTop(h, {
                name: "Storm",
                children: SliceHeads(h, {
                  children: [
                    SliceHead(h, { running: true, children: Avatar(h, { face: faces.stormLead, size: 16 }) }),
                    SliceHead(h, { running: true, children: Avatar(h, { face: faces.worker, size: 16 }) }),
                    SliceHead(h, { running: false, children: Avatar(h, { face: faces.stormPm, size: 16 }) })
                  ]
                })
              }),
              SliceRoll(h, { state: "working", children: "2 running" }),
              SliceNow(h, { children: "STHDEV, Mac mini" })
            ]
          }),
          SliceEntry(h, {
            current: false,
            onSelect: pressed,
            children: [
              Avatar(h, { face: faces.homelab, size: 32 }),
              SliceTop(h, { name: "Homelab" }),
              SliceRoll(h, { state: "asleep", children: "0 running" }),
              SliceNow(h, { children: "ubuntu-docker" })
            ]
          }),
          SliceEntry(h, {
            current: false,
            onSelect: pressed,
            children: [
              Avatar(h, { face: faces.media, size: 32 }),
              SliceTop(h, { name: "Media", children: SliceNew(h) }),
              SliceRoll(h, { state: "starting", children: "1 running, 1 unreachable" }),
              SliceNow(h, { children: "STHBAZZ, unraid" })
            ]
          })
        )
    })
  })
