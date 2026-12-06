import { Schema } from "effect"
import { View } from "spar"
import { Content } from "../content.ts"
import { Live } from "../live.ts"
import { Avatar, Face } from "./Avatar.tsx"

export const Message = View.make(
  "Message",
  { face: Face, who: Live(Schema.String), time: Live(Schema.String), children: Content },
  ({ face, who, time, children }) => (
    <article class="msg" aria-label={`Message from ${face._tag === "Me" ? "Shane" : face.who}`}>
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
