---
id: sto-0w8r
status: closed
deps: []
links: []
created: 2026-12-06T12:18:06Z
type: bug
priority: 2
assignee: Shane Keulen
parent: sto-5jk5
---
# One person, one actor: Shane is not both 'Shane' and 'shane'

Found by foundation in #76: the Timeline's Who filter lists 'Shane' (the Person actor) and 'shane' (the Human node in the graph) separately, because one person acts under two actor names. Identity work: decide the one actor a Human node's person acts as, map the other onto it where facts are read, and leave stored facts as they are (public protocol: stored data keeps its meaning; old facts must still read correctly).

## Acceptance Criteria

The Who filter lists Shane once, and filtering to him shows rows from both old actor names; a test reads old facts written under each name and credits them to the same person.

