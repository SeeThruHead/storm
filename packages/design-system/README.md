# @storm/design-system

Storm's own tokens and components, written on Spar core. It is not a themed copy of the Spar UI kit. The look comes from `docs/mockup-4.html`.

## Tokens

- `tokens.ts` holds the palettes as data: `graphiteDark` (the default, on `:root`) and `graphiteLight`. Light switches on with `data-theme="light"` on `<html>` and nothing else. Colour and shape are separate: `colourTokens` per theme, `shapeTokens` once.
- `themeSheet()` builds the CSS custom properties. Render it with `<ThemeStyle />` and import `@storm/design-system/styles.css` once.
- `contrast.ts` and `tokens.test.ts` hold the AA law: every text colour, on every ground it is used on, is at least 4.5:1 in both themes. A new pairing in the components goes into `textPairings`.

Mockup-4 values that were moved to pass AA:

| Theme | Token   | Mockup    | Now       |
| ----- | ------- | --------- | --------- |
| dark  | faint   | `#7f8186` | `#94969b` |
| light | faint   | `#6a6c71` | `#5e6065` |
| light | accent  | `#3d6aa3` | `#2e5b94` |
| light | done    | `#2e7d4a` | `#1f6e3b` |
| light | blocked | `#c23b2c` | `#b52e1f` |

## Components

Each component is made of small pieces that take children. A caller adds a piece or leaves it out; no piece has a "maybe empty" prop.

| Component      | Pieces                                                                                                                            |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Avatar         | `Avatar` with a `Face`: a slice character sprite, initials, Shane, or a person                                                    |
| Sidebar entry  | `SliceEntry`, `SliceTop`, `SliceNew`, `SliceHeads`, `SliceHead`, `SliceRoll`, `SliceNow`                                          |
| Team card      | `TeamCard` (fixed 70px), `CardTop`, `CardDoing`, `CardWork`, `Machine`, `Stage`, `Server`, `CardText`                             |
| Chips          | `Chip` (plain, accent, done, blocked tones), `FilterChips`                                                                        |
| Status         | `StatusDot`, which says its state in hidden text                                                                                  |
| Panel          | `Panel`, `PanelHead`, `PanelSub`, `PanelTools`, `PanelBody`                                                                       |
| Dialog         | `Dialog` (a portal with `Overlay.modal`), `DialogFoot`                                                                            |
| Key popup      | `KeyPopup`, the Ctrl+A next keys                                                                                                  |
| Message        | `Message` (avatar, name, time, body)                                                                                              |
| Message blocks | `Block`, `BlockHead`, `Pill`, `ToolCard` with `TermLines`, `DiffBlock`, `PlanBlock`, `QuestionBlock`, `SecretBlock`, `ImageBlock` |
| Message rail   | `MessageRail`, at most 20 ticks (`rail/ticks.ts` keeps the first, the latest and the current), a card on hover or focus           |

Every piece is a plain view made with `Props.view`, whose props are plain values, and lists are `.map` with a `key`. The one exception is `Dialog`, an `Effect.fn` component, because it opens an overlay.

The character sets in `avatars/` are the per-slice pixel art from mockup-4. They are private to this package's use in Storm.

## Borrowed from the Spar UI kit

Nothing. The dialog uses Spar core's `Overlay.modal` and `View.portal`.

## Stories

`apps/stories` has a story for each component and state, using the sample data in `samples.ts` that the unit tests use too. `bun run stories` builds it and plays every story in Chromium at 390 and 1440 wide, in dark and light, with an axe audit (WCAG 2.2 AA) and a check that nothing scrolls sideways.

## Side by side with mockup-4

Compared on 2026-12-06 at 1440 by 900, in dark and light. One side is `docs/mockup-4.html` as it opens (and with `#light`). The other is Storm on the fake backend, plus the sidebar entry and team card stories.

**What matches:**

- the graphite palette in both themes, apart from the AA moves in the table above
- the three columns: sidebar, centre and right panel
- the sidebar entry: sprite, name, a roll-up line with a status dot, and a machine line
- the 70px team card: sprite, monospace name, time, doing line with dot, and a work line with machine, chip and PR
- the question and secret blocks, with the primary button in the accent colour
- the page list with its Ctrl+A keys

The stories show every card and entry piece drawn as in the mockup.

**What differs, and why:**

| Where                          | Mockup-4                                                         | Storm                                                    | Why                                                                                                                                                           |
| ------------------------------ | ---------------------------------------------------------------- | -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Sidebar entry in the app       | Team name, member sprites at the right, "N agents on M machines" | Leader's name, no member sprites, "N agents"             | The default mapping ("Slices only") names an entry by its leader, and graph nodes have no machine yet. `SliceHeads` exists and the client doesn't use it yet. |
| Team card in the app           | Time, machine, chip and PR in the work line                      | No time; the work line holds the team and terminal count | Agent nodes carry no machine or PR yet. Each status has a `since`, but the client doesn't pass it to `CardTop` yet.                                           |
| Unreachable in a sidebar entry | A red ring after "1 unreachable"                                 | The roll-up dot only                                     | `SliceRoll` takes one state. The ring was not carried over.                                                                                                   |
| Page list                      | An icon beside each page; the Inbox count in a box               | No icons; "10 unread" as a chip                          | The icons are not built yet.                                                                                                                                  |
| Bottom of the sidebar          | "Viewing from work Mac" and a theme button                       | Not there; Ctrl+A l switches theme                       | The work/home boundary (`packages/cluster`) is not built.                                                                                                     |
| Header                         | The next automation as a chip ("nightly check")                  | Not there                                                | Automations are not built.                                                                                                                                    |
| Right panel                    | The board: PR lifecycle, who has what, up next                   | The agent panel: status and sessions                     | The board is not built; the panel shows the picked agent.                                                                                                     |
| Composer                       | Mic and send icons inside the field                              | A text field and a Send button                           | Voice input is not built.                                                                                                                                     |
| Work-Mac messages              | "From the work Mac" and "Sent back" blocks                       | Not there                                                | The work/home boundary is not built.                                                                                                                          |
| Question choices               | Plain buttons                                                    | Numbered 1, 2, … buttons                                 | `QuestionBlock` numbers its choices, and nothing records why. No key picks a choice by its number yet, so the number is only a label.                         |
| Sidebar width                  | 272px                                                            | 248px (220px on the Focus screen)                        | The screen layout gives this width in `Screens.ts`. It is data, so it can change without touching a component.                                                |
| Rail ticks                     | 11px apart                                                       | 24px tall                                                | The 24px touch-target rule (see below).                                                                                                                       |

## House rules

- No coloured stripe down one edge of a box. Mark a block's kind with a label, an icon or a tint.
- Nothing blinks.
- Everything is reachable by keyboard, with a visible focus ring.
- AA contrast in both themes, checked by the token law and again in the browser.

Diff and plan counts are worked out from their lines and items, never passed in. A secret prompt hands the typed value to its callback on submit and never keeps it in state; once stored it shows only where it went. Rail ticks are 24px tall, wider apart than mockup-4's 11px, so each one meets the 24px touch-target rule the story audit checks.
