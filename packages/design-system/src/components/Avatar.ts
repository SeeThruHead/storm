import { Schema } from "effect"
import type { Html } from "effect/ui/html"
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
  fontSize: `${Math.round(size * initialsScale)}px`
})

const describe = Face.match({
  Me: (): string => "Shane",
  Sprite: (sprite): string => `${sprite.who}, ${characterName(sprite.sprite)}`,
  Initials: (initials): string => initials.who,
  Person: (person): string => person.who
})

const markOf = Face.match({
  Me: (): string => "S",
  Sprite: (): string => "",
  Initials: (initials): string => initials.initials,
  Person: (person): string => person.initials
})

const kindOf: Readonly<Record<Face["_tag"], string>> = { Sprite: "boss", Initials: "tile", Me: "me", Person: "person" }

export const Avatar = <M>(h: Html.H<M>, { face, size }: { readonly face: Face; readonly size: number }) =>
  Face.isAnyOf(["Sprite"])(face)
    ? h.img.class("boss").attrs({
        src: spriteUrl(face.sprite),
        width: String(size),
        height: String(size),
        alt: describe(face)
      })
    : h.span
        .class(kindOf[face._tag])
        .style(sized(size))
        .attrs({ role: "img", "aria-label": describe(face) })
        .children(markOf(face))
