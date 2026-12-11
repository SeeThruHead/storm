import { Avatar } from "@storm/design-system/components/Avatar.ts"
import { CardDoing, CardText, CardTop, CardWork, TeamCard } from "@storm/design-system/components/TeamCard.ts"
import type { NodeName } from "@storm/kernel/Ids.ts"
import { Schema } from "effect"
import { Html } from "effect/ui/html"
import { memberFace } from "../faces.ts"
import { pickAgent } from "../shell/Commands.ts"
import { Placed, register } from "../shell/Component.ts"
import { cards } from "../shell/Derive.ts"
import type { Card } from "../shell/Derive.ts"
import { LiveRead } from "../shell/Live.ts"
import { Asking, ask, ran } from "../shell/Run.ts"

const terminalCount = (count: number): string => {
  if (count === 0) return ""

  if (count === 1) return "1 terminal"

  return `${count} terminals`
}

const CardBox = (h: Html.H<Asking>, { card, picked }: { readonly card: Card; readonly picked: NodeName | null }) =>
  TeamCard(h, {
    picked: picked === card.node,
    onPick: ask(pickAgent, { agent: card.node }),
    children: [
      Avatar(h, { face: memberFace(card.slice, card.node), size: 32 }),
      CardTop(h, { name: card.node, time: "" }),
      CardDoing(h, { state: card.state, children: card.note }),
      CardWork(h, {
        children: [CardText(h, { children: card.slice }), CardText(h, { children: terminalCount(card.terminals) })]
      })
    ]
  }).key(`${card.slice} ${card.node}`)

export const Strip = Html.component({
  name: "Strip",
  props: Placed,
  model: Schema.Null,
  message: Asking,
  reads: { live: LiveRead }
}).make({
  init: () => null,
  update: { Asked: ($, request) => $.run(ran(request)) },
  view: (h) =>
    h.section
      .class("strip")
      .attr("aria-label", "Agents")
      .children(cards(h.reads.live).map((card) => CardBox(h, { card, picked: h.reads.live.viewer.agent })))
})

export const strip = register("storm/strip", Strip)
