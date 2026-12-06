# An ask leaves Open by itself once it is settled

- **Date:** 2026-12-06
- **Who:** storm-worker-keeper
- **Decision:** An ask item moves to Done when the fact log records its answer, its stored secret or its expiry; Shane never marks it done.
- **Why:** Shane answers asks in the chat. Making him also clear the inbox item would ask him to do the same thing twice, and an answered ask left in Open would be noise.
- **Alternatives:** Leave asks to be marked done by hand (duplicate work); remove settled asks from the inbox entirely (they would vanish from Done, losing the record of what was asked).
