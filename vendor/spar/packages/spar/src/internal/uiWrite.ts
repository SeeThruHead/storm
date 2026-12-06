import { Effect, Option } from "effect"
import { write } from "../render/build/action.ts"
import type { UiWrite } from "../render/build/action.ts"
import { Backing } from "../render/build/reactive.ts"
import type { Backed } from "../render/build/reactive.ts"
import * as Timeline from "../render/Timeline.ts"
import type { Kept } from "./uiTree.ts"
import { writeWith } from "./written.ts"

const changedFrom = <A>(kept: Kept<A>, next: () => A): Option.Option<A> => {
  const value = next()

  return Object.is(kept.read(), value) ? Option.none() : Option.some(value)
}

export const uiWrite = <A>(self: Backed<A, Kept<A>>, next: () => A, why?: string): UiWrite => {
  const kept = self[Backing]

  return write(
    Effect.flatMap(
      writeWith(kept, "set", () => changedFrom(kept, next)),
      (landed) =>
        landed
          ? Timeline.note(
              "ui",
              `${kept.path.join(" / ")} . ${kept.name}`,
              () => Option.getOrNull(kept.encoded()),
              why,
            )
          : Effect.void,
    ),
  )
}
