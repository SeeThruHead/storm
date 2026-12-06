# Every served action checks the caller, from Server.layer

- Date: 2026-12-06
- Who: storm-worker-contracts
- Decision: `Server.layer` adds the Identified middleware to every action it serves, and `Server.client` adds it to the group it decodes, instead of each context's action group opting in.
- Why: Only the graph and sessions groups had opted in, so comms, work, artifacts, timeline, inbox, terminals and performance answered any caller, and terminals answering anyone meant any local process could type into Shane's shells. The one place every action is served is the one place the check can't be forgotten.
- Alternatives: Add `.middleware(Identified)` to each context's group. That fixes today's groups, but the next group can forget it again, and nothing fails when it does.
