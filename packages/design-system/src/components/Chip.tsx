import { Schema } from "effect"
import { Props } from "spar"
import { Content } from "../content.ts"

export const Tone = Schema.Literals(["plain", "accent", "done", "blocked"])

export type Tone = typeof Tone.Type

export const Chip = Props.view({ tone: Tone, children: Content })(({ tone, children }) => (
  <span class="chip" data-tone={tone}>
    {children}
  </span>
))
