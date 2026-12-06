# Settings belong to the caller, not to a person named in the request

- **Date:** 2026-12-06
- **Who:** storm-worker-keeper, asked by storm-lead
- **Decision:** `WatchPreferences` and `SetPreferences` work on the caller's own settings (`CurrentActor`): a node caller's are kept under its node name, a person's under their handle (the owner's handle is the owner's node name), and a system caller has none. The `person` field stays in both payloads, now optional; naming anyone but the caller is refused with `PreferencesRefused` on set, and shows no settings on watch. The identity group now carries the `Identified` middleware. The browser no longer names a person: it watches and saves the settings of whoever it calls as, so a browser carrying an agent's token sees that agent's settings, not Shane's.
- **Why:** Trusting the person in the request let any caller change anyone's settings. Keeping `person` as an optional field keeps the protocol only growing.
- **Alternatives:** Removing `person` (a removal from a public payload); allowing reads of others' settings (no use for it yet, and a person's settings are theirs).
