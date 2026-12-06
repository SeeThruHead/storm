import { Schema } from "effect"
import { Props } from "spar"

export const Broken = Props.view({ name: Schema.String, problem: Schema.String })(({ name, problem }) => (
  <div class="broken" role="alert">
    <strong>{name}</strong>
    <span>{problem}</span>
  </div>
))
