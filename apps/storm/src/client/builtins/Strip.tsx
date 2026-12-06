import { Avatar } from "@storm/design-system/components/Avatar.tsx"
import { CardDoing, CardText, CardTop, CardWork, TeamCard } from "@storm/design-system/components/TeamCard.tsx"
import { NodeName } from "@storm/kernel/Ids.ts"
import { Effect, Schema } from "effect"
import { For, Reactive, compose, withEffectProps, withProps } from "spar"
import { memberFace } from "../faces.ts"
import { cardKey, keyParts } from "./cardKey.ts"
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
  view: compose(
    withProps({ options: NoOptions }),
    withEffectProps(
      Effect.fnUntraced(function* () {
        const sdk = yield* Sdk
        return {
          cards: sdk.live.select(cards),
          picked: sdk.live.select((state) => state.viewer.agent),
          onPick: (agent: string) => sdk.commands.run(pickAgent, { agent: NodeName.make(agent) })
        }
      })
    )
  )((props) => (
    <section class="strip" aria-label="Agents">
      <For each={props.cards} by={cardKey}>
        {(card, key) => (
          <TeamCard
            picked={Reactive.map(props.picked, (now) => now === keyParts(key).node)}
            onPick={props.onPick(keyParts(key).node)}
          >
            <Avatar face={memberFace(keyParts(key).slice, keyParts(key).node)} size={32} />
            <CardTop name={keyParts(key).node} time="" />
            <CardDoing state={Reactive.map(card, (now) => now.state)}>
              {Reactive.map(card, (now) => now.note)}
            </CardDoing>
            <CardWork>
              <CardText>{Reactive.map(card, (now) => now.slice)}</CardText>
              <CardText>{Reactive.map(card, (now) => terminalCount(now.terminals))}</CardText>
            </CardWork>
          </TeamCard>
        )}
      </For>
    </section>
  ))
})
