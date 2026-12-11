import { Schema } from "effect"
import { Props } from "spar"
import { allCharacters, characterName, spriteUrl } from "../avatars/characters.ts"

const SpriteName = Schema.Literals(allCharacters)

export const Face = Schema.Union([
  Schema.TaggedStruct("Sprite", { sprite: SpriteName, who: Schema.String }),
  Schema.TaggedStruct("Initials", { initials: Schema.String, who: Schema.String }),
  Schema.TaggedStruct("Me", {}),
  Schema.TaggedStruct("Person", { initials: Schema.String, who: Schema.String })
]).pipe(Schema.toTaggedUnion("_tag"))

export type Face = typeof Face.Type

const initialsScale = 0.38

const sized = (size: number) => ({
  width: `${size}px`,
  height: `${size}px`,
  "font-size": `${Math.round(size * initialsScale)}px`
})

const describe = (face: Face): string => {
  if (face._tag === "Me") return "Shane"
  if (face._tag === "Sprite") return `${face.who}, ${characterName(face.sprite)}`
  return face.who
}

const markOf = (face: Face): string => {
  if (face._tag === "Me") return "S"
  if (face._tag === "Sprite") return ""
  return face.initials
}

const kindOf: Readonly<Record<Face["_tag"], string>> = { Sprite: "boss", Initials: "tile", Me: "me", Person: "person" }

export const Avatar = Props.view({ face: Face, size: Schema.Finite })(({ face, size }) =>
  face._tag === "Sprite" ? (
    <img class="boss" src={spriteUrl(face.sprite)} width={size} height={size} alt={describe(face)} />
  ) : (
    <span class={kindOf[face._tag]} style={sized(size)} role="img" aria-label={describe(face)}>
      {markOf(face)}
    </span>
  )
)
