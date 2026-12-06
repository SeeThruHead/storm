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

Pieces that hold a list (`FilterChips`, `KeyPopup`, `TermLines`, `DiffBlock`, `PlanBlock`, `QuestionBlock`, `MessageRail`) are composed components, because Spar draws `For` only inside one. Everything else is a pure `View.make`.

The character sets in `avatars/` are the per-slice pixel art from mockup-4. They are private to this package's use in Storm.

## Borrowed from the Spar UI kit

Nothing. The dialog uses Spar core's `Overlay.modal` and `View.portal`.

## Stories

`apps/stories` has a story for each component and state, using the sample data in `samples.ts` that the unit tests use too. `bun run stories` builds it and plays every story in Chromium at 390 and 1440 wide, in dark and light, with an axe audit (WCAG 2.2 AA) and a check that nothing scrolls sideways.

## House rules

- No coloured stripe down one edge of a box. Mark a block's kind with a label, an icon or a tint.
- Nothing blinks.
- Everything is reachable by keyboard, with a visible focus ring.
- AA contrast in both themes, checked by the token law and again in the browser.

Diff and plan counts are worked out from their lines and items, never passed in. A secret prompt hands the typed value to its callback on submit and never keeps it in state; once stored it shows only where it went. Rail ticks are 24px tall, wider apart than mockup-4's 11px, so each one meets the 24px touch-target rule the story audit checks.
