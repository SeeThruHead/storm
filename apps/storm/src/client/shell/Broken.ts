import type { Html } from "effect/ui/html"

export const Broken = <M>(h: Html.H<M>, { name, problem }: { readonly name: string; readonly problem: string }) =>
  h.div.class("broken").attr("role", "alert").children(h.strong.children(name), h.span.children(problem))
