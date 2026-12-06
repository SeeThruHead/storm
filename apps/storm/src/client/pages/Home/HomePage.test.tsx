import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import * as Testing from "spar/testing"
import { HomePage } from "./HomePage.tsx"

it.live("the home page shows every placeholder slice in the slices sidebar", () =>
  Effect.gen(function* () {
    yield* Testing.mount(HomePage)
    const sidebar = yield* Testing.find("navigation", "Slices")
    yield* Testing.eventually(() => expect(sidebar.querySelectorAll("a")).toHaveLength(6))
    yield* Testing.find("link", "Storm")
    yield* Testing.find("link", "Homelab")
  }).pipe(Effect.scoped)
)
