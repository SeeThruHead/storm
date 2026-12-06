import { Schema } from "effect"
import { Props } from "spar"
import { Content } from "../content.ts"

export const PanelHead = Props.view({ title: Schema.String, children: Content })(({ title, children }) => (
  <header class="panel-head">
    <h2 class="panel-title">{title}</h2>
    {children}
  </header>
))

export const PanelSub = Props.view({ children: Content })(({ children }) => <span class="panel-sub">{children}</span>)

export const PanelTools = Props.view({ children: Content })(({ children }) => <div class="panel-tools">{children}</div>)

export const PanelBody = Props.view({ children: Content })(({ children }) => <div class="panel-body">{children}</div>)

export const Panel = Props.view({ label: Schema.String, children: Content })(({ label, children }) => (
  <section class="panel" aria-label={label}>
    {children}
  </section>
))
