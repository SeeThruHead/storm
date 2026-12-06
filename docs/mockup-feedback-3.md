# Shane's feedback on mockup round 3, 5 Dec

Verbatim where quoted; transcribed from voice.

- "This looks good."
- The status board: "kind of interesting. Who has what, what people are doing what."
- PR lifecycle: "kind of weird because it's only showing one PR. Presumably there would be one PR per worker, most likely."
- Worktrees: "I don't see here where worktrees are. Assuming I've set up most of my workers using worktrees." (The brief says worktrees are hidden as navigation; read this as showing each worker's worktree and PR as information on its card or the status board, not as a folder tree. Confirm.)
- Colours: "I don't care for the color scheme at all. Why don't you just copy the color scheme that I use in Herdr?"
- Icons: "These pixelated things kind of suck. Pixelated icons are kind of shitty. I wish you would use Mega Man bosses like I told you to."
- Mouse: "These UI elements are cool, but I don't like clicking. I don't use my mouse very much when I'm doing agent development. I tend to use my voice." Nothing may need a click; unwanted widgets can be switched off; no blinking.
- The PR lifecycle widget blinked; he asked what it was.

- Images: "I want to see inline images. Images is one of the main reasons you use chat over terminal."

- Bug, and the hierarchy rule: "When I'm on Storm PM and I click to Homelab, it still shows the Storm PM chat. It doesn't make any sense at all, even in a prototype. That's the hierarchy I was talking about. If I'm clicked on Homelab on the left, everything on the right should be underneath Homelab."

- Scrollbars: "Maybe we don't use the built-in web scroll bars because they're ugly." No native scrollbars at all; Storm draws its own slim overlay scroll indicator as a design-system component (theme tokens, shown while scrolling or on hover, keyboard scrolling unchanged).

- Scrollbar, correcting the above: "Whatever's causing it to hide and show up needs to go away. Just let it stay there forever. In fact, why don't you copy Orca's really nice scroll bar?" Always visible, no show and hide, copied from Orca.

## For the next round
- Selecting a slice scopes everything on the right to that slice: its cards, its chat (its own PM's chat by default, or the last agent you had open in that slice), its widgets. Nothing from another slice can appear. Test it by switching slices.
- Inline images in the chat (a screenshot an agent took, a chart, an image Shane pasted), shown big enough to read, opening full size without the mouse.
- Herdr app's colour scheme as Storm's default theme (take it from his Herdr app config).
- Real Mega Man boss portraits as avatars (Cut Man, Guts Man, Ice Man and the rest), one boss per agent, not generic pixel robots. Private mockup only; never published.
- One PR per worker, each with its stage, on the worker's card or the status board, alongside the worker's worktree (branch) and dev server if it has one.
- Keep the status board idea: who has what, who is doing what.
- Keyboard and voice for everything, a mic in the composer, widgets can be switched off, no blinking.
