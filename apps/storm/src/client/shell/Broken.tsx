import { Schema } from "effect"
import { View } from "spar"

export const Broken = View.make("Broken", { name: Schema.String, problem: Schema.String }, ({ name, problem }) => (
  <div class="broken" role="alert">
    <strong>{name}</strong>
    <span>{problem}</span>
  </div>
))
