# The Timeline's kinds come from the graph's taxonomy

## What changed

The Timeline used to keep its own list of eight categories (message, tool, code, ci, ask, error, deploy, plan), their labels, the icon for each, and which category each stored fact kind fell under. All of that is now in the graph's taxonomy, and the Timeline reads it from `taxonomyOf(graph)`.

- Storm's eight categories are entries in the taxonomy of every graph (`storedCategories` in `packages/graph/src/Events.ts`). Each says which stored fact kinds it gathers (`covers`) and which icon it shows.
- A graph can declare an entry under one of those names to relabel it. If the declaration leaves out `covers` or `icon`, it keeps Storm's. It can also gather stored kinds under a kind of its own with `covers`.
- A fact whose kind no entry gathers shows under its own kind name, as a filter of its own. Nothing is dropped.
- Icons are a closed set of shapes Storm can draw (`IconName`). An entry picks one, or gets the plain page. Colours follow the icon, so a graph's own kind can borrow a colour.

## Rules

- A graph can't put one stored kind under two entries. `Taxonomy.checked` refuses it when the graph loads, with `KindsOverlap` naming the kind and both entries. The default graph passes.
- A kind an agent records can't be named like a stored fact kind or one of Storm's categories, so their filters can't merge. A graph may still declare a category's name to relabel it, but no agent can record an event of that kind.

## The protocol

`KindEntry` (returned by `GetTaxonomy`) grows two optional fields, `covers` and `icon`. Its `kind` is now any lower-case name, since Storm's own categories are listed too. That is wider than before, so old answers still decode. `EventSpec` grows the same two optional fields.

## The journey

The journey runs on the fake backend. A real-backend Storm can't record an event in a journey, because agents record events only through tools served inside a Claude session, and the journeys run no Claude harness. The fake graph declares `risk`, which no Timeline code names. On a Storm of its own, a message mentioning a risk leads storm-pm to record one. The Timeline then shows a "Risk 1" filter, and picking it shows only that row.
