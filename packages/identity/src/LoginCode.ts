import { Schema } from "effect"

export const LoginCode = Schema.String.check(Schema.isPattern(/^[0-9a-f]{64}$/)).pipe(Schema.brand("LoginCode"))

export type LoginCode = typeof LoginCode.Type

export class LoginRefused extends Schema.TaggedError<LoginRefused, { readonly brand: unique symbol }>()(
  "LoginRefused",
  { message: Schema.NonEmptyString }
) {}
