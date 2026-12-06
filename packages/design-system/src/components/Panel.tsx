import { Schema } from "effect"
import { View } from "spar"
import { Content } from "../content.ts"

export const PanelHead = View.make("PanelHead", { title: Schema.String, children: Content }, ({ title, children }) => (
  <header class="panel-head">
    <h2 class="panel-title">{title}</h2>
    {children}
  </header>
))

export const PanelSub = View.make("PanelSub", { children: Content }, ({ children }) => (
  <span class="panel-sub">{children}</span>
))

export const PanelTools = View.make("PanelTools", { children: Content }, ({ children }) => (
  <div class="panel-tools">{children}</div>
))

export const PanelBody = View.make("PanelBody", { children: Content }, ({ children }) => (
  <div class="panel-body">{children}</div>
))

export const Panel = View.make("Panel", { label: Schema.String, children: Content }, ({ label, children }) => (
  <section class="panel" aria-label={label}>
    {children}
  </section>
))
