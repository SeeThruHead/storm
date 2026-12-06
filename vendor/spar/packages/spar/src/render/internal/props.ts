import { Option, Predicate, Schema } from "effect"
import { Direct, isReactive } from "./reactive.ts"

export type Field = Schema.Codec<unknown, unknown>

export type Fields = Readonly<Record<string, Field>>

export type Show = (value: unknown) => Option.Option<Schema.Json>

const shows = new WeakMap<object, Show>()

export const kind = <T>(is: (value: unknown) => value is T, show: Show): Schema.declare<T> => {
  const schema = Schema.declare(is)

  shows.set(schema, (value) => (is(value) ? show(value) : Option.none()))

  return schema
}

export const named =
  (name: string): Show =>
  () =>
    Option.some(name)

export const encoded =
  (schema: Field): Show =>
  (value) =>
    Option.flatten(
      Option.liftThrowable(() => Schema.encodeUnknownOption(Schema.toCodecJson(schema))(value))(),
    )

const currently = (value: unknown): Option.Option<unknown> => {
  if (!isReactive(value)) return Option.some(value)

  return Option.map(Option.fromUndefinedOr(value[Direct]), (now) => now.read())
}

export const shown = (field: Field, value: unknown): Option.Option<Schema.Json> => {
  const show = shows.get(field)

  return show === undefined ? Option.flatMap(currently(value), encoded(field)) : show(value)
}

const asJson = (value: unknown): Option.Option<Schema.Json> =>
  Option.flatten(Option.liftThrowable(() => Schema.decodeUnknownOption(Schema.Json)(value))())

const plainly = (value: unknown): Option.Option<Schema.Json> => {
  if (!isReactive(value)) return asJson(value)

  return Option.flatMap(Option.fromUndefinedOr(value[Direct]), (now) => asJson(now.read()))
}

const undeclaredShown = (props: unknown): Readonly<Record<string, Schema.Json>> =>
  Object.fromEntries(
    Object.entries(Object(props)).flatMap(([name, value]) =>
      Option.toArray(Option.map(plainly(value), (json) => [name, json] as const)),
    ),
  )

export const allShown = (
  fields: Fields | undefined,
  props: unknown,
  built?: unknown,
): Readonly<Record<string, Schema.Json>> => ({
  ...undeclaredShown(built),
  ...(fields === undefined ? undeclaredShown(props) : declaredShown(fields, props)),
})

const declaredShown = (fields: Fields, props: unknown): Readonly<Record<string, Schema.Json>> =>
  Object.fromEntries(
    Object.entries(fields).flatMap(([name, field]) =>
      Option.toArray(
        Option.map(
          shown(field, Predicate.hasProperty(props, name) ? props[name] : undefined),
          (value) => [name, value] as const,
        ),
      ),
    ),
  )
