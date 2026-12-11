import { Avatar } from "@storm/design-system/components/Avatar.tsx"
import { CardDoing, CardText, CardTop, CardWork, TeamCard } from "@storm/design-system/components/TeamCard.tsx"
import { NodeName } from "@storm/kernel/Ids.ts"
import { Effect, Schema } from "effect"
import { View } from "spar"
import { memberFace } from "../faces.ts"
import { pickAgent } from "../shell/Commands.ts"
import { define, noEvents } from "../shell/Component.ts"
import { cards } from "../shell/Derive.ts"
import { Sdk } from "../shell/Sdk.ts"

const NoOptions = Schema.Struct({})

const terminalCount = (count: number): string => {
  if (count === 0) return ""

  if (count === 1) return "1 terminal"

  return `${count} terminals`
}

export const Strip = define({
  name: "storm/strip",
  options: NoOptions,
  publishes: noEvents,
  view: Effect.fn("Strip")(
    function* (_props: { readonly options: typeof NoOptions.Type }) {
      const sdk = yield* Sdk

      return {
        cards: sdk.live.select(cards),
        picked: sdk.live.select((state) => state.viewer.agent),
        onPick: (agent: NodeName) => sdk.commands.run(pickAgent, { agent })
      }
    },
    Effect.map(
      View.of((props) => (
        <section class="strip" aria-label="Agents">
          {props.cards.map((card) => (
            <TeamCard
              key={`${card.slice} ${card.node}`}
              picked={props.picked === card.node}
              onPick={props.onPick(card.node)}
            >
              <Avatar face={memberFace(card.slice, card.node)} size={32} />
              <CardTop name={card.node} time="" />
              <CardDoing state={card.state}>{card.note}</CardDoing>
              <CardWork>
                <CardText>{card.slice}</CardText>
                <CardText>{terminalCount(card.terminals)}</CardText>
              </CardWork>
            </TeamCard>
          ))}
        </section>
      ))
    )
  )
})
