import { Schema } from "effect"
import { Props } from "spar"
import { Content } from "../content.ts"
import { Avatar, Face } from "./Avatar.tsx"

export const Message = Props.view({ face: Face, who: Schema.String, time: Schema.String, children: Content })(
  ({ face, who, time, children }) => (
    <article class="msg" aria-label={`Message from ${Face.isAnyOf(["Me"])(face) ? "Shane" : face.who}`}>
      <div>
        <Avatar face={face} size={32} />
      </div>
      <div>
        <div class="who">
          {who}
          <time>{time}</time>
        </div>
        <div class="msg-body">{children}</div>
      </div>
    </article>
  )
)
