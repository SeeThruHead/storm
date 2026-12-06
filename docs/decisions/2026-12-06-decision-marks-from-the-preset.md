# A decision's marks come from the default preset, not from Storm's code

- **Date:** 2026-12-06
- **Who:** storm-worker-contracts (sto-6p5f), from storm-lead's review of #58 and the PM's rule that marks are configuration
- **Decision:** `decision` stays built in for every Agent, with its label and description and no marks. The default preset (`pm-preset`, in `Preset.ts`) declares `decision` in the events it adds to each team, with the marks fine, question and terrible. When the preset expands a team, the graph's own events still win over the preset's, as declared kinds already win over built-in ones. A graph that doesn't run the preset has decisions with no marks: they show on the Timeline and under Decisions, but have no mark buttons until the graph declares some.
- **Why:** Marks are how Shane works through decisions, so they belong to the team setup he chose, not to Storm's code. Keeping the label and description built in means every agent can still record a decision with no setup.
- **Alternatives:** Marks hard-coded on the built-in kind (the first version of #58, rejected in review). No built-in decision at all, only the preset's (rejected: a graph without the preset couldn't record decisions). The preset's events overriding the graph's (rejected: a team couldn't change its own marks).
