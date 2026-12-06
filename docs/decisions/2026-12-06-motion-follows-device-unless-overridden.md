# Movement on the live graph follows the device unless the person overrides it

- **Date:** 2026-12-06
- **Who:** storm-worker-keeper
- **Decision:** The motion preference has three values: `device` (the default), `reduce` and `full`. The shell writes it as `data-motion` on `.storm`. CSS keeps the operating system's `prefers-reduced-motion` rule for every value except `full`, and `reduce` hides the moving letters even when the system allows motion. The setting is saved with the person's other preferences.
- **Why:** Shane asked for reduced motion to follow each device's own setting unless he overrides it. Leaving the default as `device` means a phone set to reduce motion keeps doing so while the Mac moves, and one saved override applies everywhere.
- **Alternatives:** A plain on/off saved per person (would override every device's setting by default); per-device storage of the override (would not follow him between devices).
