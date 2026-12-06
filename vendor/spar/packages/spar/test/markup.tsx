import { Markup, Reactive } from "spar"

export const ArticleView = ({ body }: { readonly body: Reactive.Reactive<Markup.Markup> }) => (
  <article aria-label="Body" markup={body} />
)
