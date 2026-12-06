# Everything Macro does, and where it lands in Storm

Read from the code in `~/code/macro` on 5 Dec 2026 (602 commits; the actions in each package, the page's routes and shortcuts, the tasks CLI, the e2e scenarios, `docs/architecture.md` and the parity files in `docs/parity/`). Storm coverage is marked against `docs/brief.md` ("Everything Macro does, in Storm") and `docs/design.html` as they stand today.

- **planned**: Storm's design names it; the context or screen is given.
- **partial**: Storm's design covers part of it; what is missing is said.
- **missing**: nothing in Storm's brief or design covers it yet.

Paths are relative to `~/code/macro`. "Built" means the action, screen or rule exists in the code with tests. A few rows are marked **domain only** (rules and events exist, no action or screen yet) or **designed only** (in Macro's parity files, not built); they are listed because the mockup should not lose them, but they are not things Macro does today.

## What the mockup must add

Most important first. Each is something Macro does today that Storm's design does not show yet.

1. **Ticket filtering and saved views** (missing). Macro has a filter language (status, priority, assignee with Me and Unassigned, project, tags, due buckets), group by and sort, saved as named views, private or shared, pinned and ordered per person, kept in the URL, and run on the server in the viewer's time zone. Storm's board is grouped by status and nothing else. The ticket panel for a slice needs filter, group, sort and saved views.
2. **The inbox** (missing). One list per person of assignments, mentions, replies, agent results and undeliverable runs, each read or unread and open, done or snoozed until a time, with marks that follow on every device at once. Storm has notifications as a primitive and phone pings, but no inbox screen. (Macro also has a "waiting on you" kind; Shane does not want a "Needs you" grouping, so that kind should not become a section.)
3. **Ticket structure** (partial). Parent and subtasks, dependencies with "ready" (nothing open blocks it) and "blocked" lists, symmetric related links, projects with derived progress ("4 of 9 done"), workspace tags with colours, priority, type, level, due dates, and short keys with a settable prefix (`mac-5pxd`). Storm's Work has states, links and assignees; the rest is not drawn.
4. **Global search and Cmd+K as search** (missing). Prefix search over every entity kind the viewer may see and over chat messages, with snippets marking the matched words. Storm plans session history search and a command palette, but not search across tickets, docs and messages.
5. **Ticket discussion** (partial). Comments on a ticket are full chat messages: replies, threads, reactions, edits, mentions that notify. Storm's Work has `comment`; replies, reactions and mentions on tickets are not shown.
6. **Chat message actions** (partial). Edit and delete your own message (a deleted root keeps its thread), emoji reactions, unread counts and mark read per conversation and per thread, direct conversations that are found again by their members, channel purpose, archive. Storm's Comms names channels, threads and mentions only.
7. **A post shows what it did** (missing). Each post lists who it woke, who was queued and until when, who was held and why; a post that failed to send stays in place with Retry. This is how Shane watches agent traffic in the rooms today.
8. **Who knows what, bios and intros** (partial). An agent's one-line bio (what it is on now), its intro (what it owns and knows), and "who knows about X" ranked with evidence from past answers. Storm's design takes "who-knows-what" from the rooms but no screen or action shows it.
9. **Bulk changes, delete and restore with undo** (missing). One change applied to many tickets at once, all or none; delete with undo and restore.
10. **Copy link and copy branch name from a ticket** (missing). The keyboard copies a ticket's link or its branch name and says so.
11. **Import with original times and keys** (partial). Tickets imported with their created time and old key (owner only), the tk files import, and chat messages imported with their authors and times, rerun-safe. Storm plans the tk adapter and Slack import; keeping old keys and created times is not said.
12. **API tokens and agent tokens in the page** (partial). Issue (shown once), list and revoke tokens, tokens owned by an agent, an admin token written at first start. Storm's Identity has principals and the vault, not tokens.
13. **Membership roles** (partial). Guest, member and owner per workspace, the last owner kept, removal taking someone out of every channel. Storm has capabilities on graph nodes for agents; roles for the humans who join (Slack people, a second person) are not shown.
14. **Panes in the address and restored after reload** (partial). Macro's panes are named in the URL so a link reopens them, and come back after a reload. Storm plans tmux-style splits; links to a layout are not said.
15. **Due-date reminders** (missing). A timer fires when a due date arrives (09:00 in the owner's zone for a whole day) and lands in the inbox.

Docs are not in this list because Macro has not built them either (see Docs below); Storm's `Node.doc` already goes further than Macro does.

## Tickets and boards

| Capability | Macro | Storm |
| --- | --- | --- |
| Create a ticket with title, description, status, type, priority, level, assignees, due date, tags, project, parent, dependencies, visibility | `packages/tasks/src/Actions.ts` (`create_task`), `Task.ts` | partial: Work `create`; the fields beyond status and assignee are not in the design |
| Change one field of a ticket by its key or a unique prefix of it | `packages/tasks/src/Actions.ts` (`update_task`) | planned: Work `move`, `assign` |
| One change to several tickets at once, all or none | `update_tasks` | missing |
| Delete a ticket and restore it | `delete_task`, `restore_task` | missing |
| Show a ticket with its parent's title, what blocks it, what it blocks, its children | `show_task` | partial: Work `link`; the blocking and parent views are not drawn |
| List tickets filtered by status, category, assignee or tag | `list_tasks` | planned: Work `list(query)`, board node |
| Ready tickets (no open dependency) and blocked tickets, most urgent first | `ready_tasks`, `blocked_tasks` | missing |
| Statuses Not started, In progress, In review, Completed, Canceled, each with a category | `packages/tasks/src/Task.ts` | planned: a board's own statuses (`Node.board`) |
| Types (task, bug, feature, epic, chore), priority (urgent to backlog), level 0 to 4 | `Task.ts` | missing |
| Private or workspace-visible tickets | `Task.ts` (`Visibility`) | partial: Topology visibility covers nodes, not single tickets |
| Short keys from a prefix and the shortest free part of the id; set and read the prefix | `TaskPrefix.ts`, `set_task_prefix`, `get_task_prefix` | missing |
| Import a ticket with its created time and old key (owner only); `create_task` refuses a created time | `import_task` | partial: tk adapter planned; keys and times not said |
| External reference on a ticket (its id in another tracker) | `Task.ts` (`ExternalRef`) | planned: Work adapters sync with tk, Linear, Jira |
| Workspace tags with a colour, no duplicate names whatever the case | `create_tag`, `list_tags` | missing |
| Projects: create, update one field, delete (tickets stay), list with progress of tickets you may see | `packages/tasks/src/ProjectActions.ts` | missing (a board per slice is the nearest) |
| Parent and subtasks, with a derived "n of m done" | `Graph.ts`, `TaskFamily.ts` | missing |
| Dependencies and symmetric related links | `Graph.ts`, `packages/workspace/src/Link.ts` | partial: Work `link` |
| Comments on a ticket (full chat messages with replies) | `packages/chat/src/Actions.ts` (`post_on_entity`, `read_entity_messages`) | partial: Work `comment` |
| Task list: rows with priority, status, title, tags, due, project, assignees; edit any cell in place | `apps/web/src/pages/tasks/TasksPage.tsx`, `packages/ui/src/TaskList.tsx`, `TaskRow.tsx` | partial: ticket views named in the design system, not drawn |
| Board: columns by status, priority, assignee, due bucket or project; drag or keyboard move sets the field; add in a column presets it; date-range drop asks for a day | `packages/ui/src/TaskBoard.tsx`, `Board.tsx`, `apps/web/src/tasks/boarding.ts` | partial: kanban by status planned on `Node.board`; other groupings missing |
| Backlog in rank order | not in Macro | planned: the board in rank order |
| Task sheet: property panel, subtasks, dependencies, discussion, activity | `packages/ui/src/TaskSheet.tsx`, `apps/web/src/pages/tasks/TaskDetailPage.tsx` | partial: the agent's board panel; a ticket detail view is not drawn |
| Composer: `C T` anywhere, presets from where it opened, drafts per place that survive reload, create once even if resent, recover a refused draft | `packages/ui/src/TaskComposer.tsx`, `apps/web/src/tasks/Drafts.ts`, `pages/tasks/TaskComposerDialog.tsx` | missing |
| Due date picker with suggestions and typed dates | `packages/ui/src/DateField.tsx`, `pages/tasks/DueDateDialog.tsx` | missing |
| Keyboard: J/K, X select, E done, Shift+E not done, U and Shift+U unread, R rename, Cmd+D duplicate, Delete with undo, copy link, copy branch name | `packages/ui/src/TaskKeys.ts`, `apps/web/src/tasks/copying.ts`, e2e `tasks.feature` | partial: keyboard-first is a Storm rule; the ticket keys are not designed |
| Toast "Task created" with Open and Open split | `packages/ui/src/Toast.tsx` | missing |
| The tasks CLI with tk's verbs (create, show, add-note, ls, ready, blocked, closed, start, close, reopen, status, dep, undep, link, unlink, query, search, import, members) | `apps/tasks-cli/src/Commands.ts` | planned: every action is a CLI command (`@storm/framework`); tk's verb set is not listed |
| Import a `.tickets/` folder | `apps/tasks-cli/src/Import.ts` | planned: Work's tk adapter |
| Custom fields (choice, entities, people, date) per kind | `packages/workspace/src/Field.ts`, `FieldCommands.ts` (domain only) | missing |
| Timeline (Gantt), templates, time tracking | `docs/parity/tasks.md` TG, TM, TX (designed only, later) | missing |
| Assigning an agent wakes it with the ticket as context | `docs/parity/tasks.md` TA-1 (designed only) | planned: a pool `takesFrom` a board |
| Linked pull requests on a ticket | `docs/parity/tasks.md` TD-7 (designed only) | planned: the agent's panel shows its PR; ticket to PR link via the work unit |
| Board spans repos; each board names its backing store and shows sync state | not in Macro | planned: `Node.board` with `repos` and `store` |
| Jira only on the work side | not in Macro | planned: Work, Cluster placement |

## Saved views

| Capability | Macro | Storm |
| --- | --- | --- |
| Save a view (filter, grouping, sort, layout) private or shared with the workspace | `packages/workspace/src/Views.ts` (`save_view`) | missing |
| Change a view's definition; rename or share it; delete it | `change_view`, `edit_view`, `delete_view` | missing |
| List views in your own order, pinned first | `list_views`, `arrange_views` | missing |
| Run a view on the server, dates as days in a given time zone | `run_view` | missing |
| Filter language and buckets (Overdue, Today, Next 7 days, custom range; Me, Unassigned, No project) | `packages/workspace/src/Filter.ts`, `Group.ts`, `Sort.ts`, `packages/kernel/src/Filter.ts` | missing |
| View bar with Save view, Save changes and Reset | `packages/ui/src/ViewBar.tsx`, `apps/web/src/pages/tasks/SavedViewBar.tsx`, `ViewDialogs.tsx` | missing |
| Built-in views: My tasks, All tasks, Created by me | `apps/web/src/tasks/views.ts` | partial: the board follows the selected agent or slice |
| List state (layout, sort, grouping, filters) kept in the URL and after reload | `apps/web/src/tasks/viewQuery.ts`, e2e "Every list state comes back after a reload" | missing |

## Docs

| Capability | Macro | Storm |
| --- | --- | --- |
| Docs as an entity kind with collaborative rich text (Loro CRDT, editor chosen by a spike) | `docs/architecture.md` decision 4 (designed only; the page has a `G D` route and no docs package) | partial: `Node.doc` in Artifacts with a kind (PRD, guide); the editor and live co-editing are not designed |
| Docs linked to tickets; a feature's life from PRD to deploy | not in Macro | planned: `specifies` edge, the life as a projection |
| Task description as markdown, shown safely | `packages/ui/src/Markdown.ts`, `Prose.tsx`, `TextEdit.tsx` | planned: Artifacts viewer renders markdown |

## Chat and rooms (people and agents in one store)

| Capability | Macro | Storm |
| --- | --- | --- |
| Channels open to members or private, with a slug, purpose and owner | `packages/chat/src/Actions.ts` (`open_channel`, `describe_channel`) | planned: channel nodes in Comms; purpose not said |
| Direct conversations found again by exactly their members | `open_direct` | partial: an agent's chat is one per agent; DMs between people and agents not said |
| Rename, archive (readable, no new posts), join, leave, add and remove members | `rename_channel`, `archive_channel`, `join_channel`, `leave_channel`, `add_channel_member`, `remove_channel_member` | partial: `member` edges in the graph; archive missing |
| List conversations with joined, members, purpose, archived and unread counts, newest activity first | `list_conversations`, `packages/chat/src/Conversations.ts` | partial: rooms in the sidebar; unread counts missing |
| Read a page of a timeline with thread previews and join or leave rows; read a whole thread | `read_conversation`, `read_thread` | planned: Comms `thread(id)`, `feed` |
| Post with mentions; a reply makes a thread; posting in an open channel joins you | `post_message` | planned: Comms `post` |
| Edit and delete your own message; a deleted root keeps its replies | `edit_message`, `delete_message` | missing |
| Emoji reactions | `react`, `unreact` | missing |
| Mark read up to a row, per conversation and per thread | `mark_read` | missing |
| Wake rules: a mention wakes an agent; depth, hourly budget, busy and pause holds; catch-up of what it missed comes with its next mention | `packages/chat/src/Wakes.ts`, `Waking.ts`, `Delivery.ts` | planned: Comms wake rules. Limits are dropped on purpose (Shane: "Get rid of all limits on the agent-to-agent chat") |
| Each post records who it woke, queued and held, and why | `Wakes.ts` (`WakeOutcome`), `packages/ui/src/PostLine.tsx` | missing |
| A post that failed stays with Retry; a resend never posts twice | `PostLine.tsx`, command id as message id | partial: outbox with idempotency keys is a Storm rule; the Retry state is not drawn |
| Import messages with author, time and their old id, rerun-safe, without waking anyone | `import_messages`, `packages/chat/src/Import.ts` | planned: Slack import (brief item 5) |
| Message list over 10,000 messages, virtualised, deleted roots and channel events shown | `packages/ui/src/MessageList.tsx`, `VirtualList.tsx` | partial: transcript blocks are designed; room timelines at scale not said |
| Threads under their message, three replies inline, on a coloured rail; a thread pane beside the timeline | `MessageList.tsx`, `packages/ui/src/ThreadPane.tsx` | partial: threads in Comms; the thread pane is not drawn |
| Markdown in messages, parsed once, no HTML, no images loaded, only safe link schemes | `packages/ui/src/Markdown.ts` | partial: chat blocks render text; safety rules not said |
| A chat page in the web app | not built (the kit's message list and thread pane exist; `docs/design/mockups/channel.html` is the design) | planned: the room view |
| Slack channel joined to a room so people can talk to the agents | not in Macro (Slack import is "out" in `docs/architecture.md`) | planned: `effect/chat` Slack adapter on a channel node |

## The agent rooms API (served from Macro for the MCP router)

| Capability | Macro | Storm |
| --- | --- | --- |
| Channels, open a channel, join, leave, post, read | `features/rooms/src/server/Actions.ts`, `Rooms.ts` | planned: Comms and channel nodes |
| Only the MCP router may call the rooms tools | `features/rooms/src/server/Endpoint.ts` | partial: Topology authorises callers; the router as caller not said |
| The courier: report agents on a machine, pending deliveries, delivered, undeliverable | `presence`, `pending`, `delivered`, `undeliverable` | planned: Sessions owns live agents on each node, so no courier is needed |
| Members with machine, status, bio and channels | `members`, `PresenceRepo.ts` | partial: the team strip shows status and machine; bio missing |
| Set a one-line bio; write an intro | `bio`, `intro` | missing |
| Who knows about something, ranked with evidence | `who`, `Knowledge.ts`, `KnowledgeRepo.ts` | partial: named as taken from the rooms; no screen or action |
| Record what an agent worked on from another source | `note_work`, `WorkNotes.ts` | missing |
| Wake guards and operator pause | `guards`, `pause` | dropped on purpose: no limits in Storm |
| Prompts an agent receives on a mention, with how to reply | `features/rooms/src/server/Prompts.ts` | partial: Comms delivers to the session; the prompt shape not said |

## Notifications and inbox

| Capability | Macro | Storm |
| --- | --- | --- |
| Inbox per person: assignment, mention, reply, agent result, waiting on you, undeliverable run, channel, discussion | `packages/notifications/src/Notifications.ts` (`read_inbox`), `Inbox.ts` | missing (notifications are a primitive; no inbox) |
| Mark read, unread, done or snoozed until a time, by item or by every row about an entity | `mark_inbox_item` | missing |
| Marks follow on every device as they happen | `inbox_changes` | missing |
| Notices from mentions, assignments and chat, mapped above the contexts | `apps/server/src/MentionNotices.ts`, `EntityNotices.ts`, `ChatNotices.ts`, `InboxNotices.ts` | partial: policies module turns facts into actions |
| Inbox page with a preview beside the list, filters, U and Shift+U, done with undo | `apps/web/src/pages/inbox/InboxPage.tsx`, `packages/ui/src/InboxList.tsx` | missing |
| Phone push and watch notifications | not in Macro | planned: Comms outbound layers, Pebble and phone |

## Search

| Capability | Macro | Storm |
| --- | --- | --- |
| Search entities of every kind and chat messages by word starts, best title match first, with snippets | `features/search/src/Search.ts`, `packages/chat/src/server/MessageSearchRepo.ts`, `packages/kernel/src/Search.ts` | missing |
| Command palette: search or do (Cmd+K) | `packages/ui/src/CommandPalette.tsx` | planned: command palette with tmux-style bindings |
| Find in a channel, `from:` a sender | `docs/parity/chat.md` CF (designed only) | missing |
| Search past agent sessions across machines | not in Macro | planned: Sessions, session history panel |

## Activity

| Capability | Macro | Storm |
| --- | --- | --- |
| What was done, newest first, on one entity, by one person or agent, in a time range, limited to what you may see | `packages/workspace/src/ActivityActions.ts` (`read_activity`), `Activity.ts` | planned: activity feed across the graph (Observability) |
| Every change is an event with actor and time; nothing derived is stored | `packages/kernel/src/Log.ts`, `EntityLog.ts`, `Projection.ts` | planned: fact log primitive |

## Identity and accounts

| Capability | Macro | Storm |
| --- | --- | --- |
| Sign in with Pocket ID over OpenID Connect (PKCE), server sessions, HttpOnly cookie | `packages/identity/src/server/OpenId.ts`, `SignInRoutes.ts`, `Sessions.ts` | planned: Identity sign-in |
| API tokens: issue (shown once), list, revoke; tokens for an agent | `packages/identity/src/Tokens.ts`, `server/ApiTokens.ts` | partial: Identity principals; tokens not named |
| Admin token made at first start and written to a mode 600 file | `packages/identity/src/server/Bootstrap.ts` | planned: admin bootstrap (from sth-life) |
| Who am I, list people, change owner | `who_am_i`, `list_people`, `change_owner` | partial: Identity `principal(id)` |
| A changing request from the session cookie must come from the app's own origin | `apps/server/src/Guard.ts` | missing |
| API tokens page and account panel with sign out | `apps/web/src/pages/settings/TokensPage.tsx`, `packages/ui/src/Tokens.tsx`, `SignedIn.tsx` | missing |
| Secrets requested from a person and kept out of messages | not in Macro | planned: Identity vault |

## Workspaces and membership

| Capability | Macro | Storm |
| --- | --- | --- |
| Create, list and rename workspaces | `packages/workspace/src/Workspaces.ts` | partial: slices and per-slice processes take this place |
| Add a person or agent with a role (guest, member, owner); change role; remove (and from every channel); the last owner stays | `add_member`, `set_role`, `remove_member` | partial: graph capabilities for agents; human roles not said |
| Live changes for one workspace, and for every workspace on one stream | `workspace_changes`, `features/account/src/AccountChanges.ts` | planned: client follows the fact log |
| Names of people, agents, tags and projects by id | `packages/workspace/src/Names.ts` | planned: Identity `resolve` |
| Entities share ids, access, links and activity, one definition per kind | `packages/kernel/src/Kind.ts`, `Family.ts`, `packages/workspace/src/server/Entities.ts` | partial: graph nodes; ticket and doc kinds not unified |
| Mentions create backlinks | `packages/workspace/src/Link.ts` | missing |
| Who may see what, decided per event | `packages/workspace/src/server/Access.ts`, `Sight.ts` | planned: Topology authorise and `visibleTo` |

## Settings and the shell

| Capability | Macro | Storm |
| --- | --- | --- |
| Panes: split, close, focus next and previous, resize; named in the URL; back after reload | `packages/ui/src/Panes.tsx`, `Layout.ts`, `apps/web/src/pages/shell/LayoutStore.ts`, `addressing.ts` | partial: tmux-style splits planned; URL and restore not said |
| `G` then a letter goes to Home, Inbox, Tasks, Projects, Docs, Settings | `apps/web/src/pages/shell/shortcuts.ts` | partial: prefix keys planned for agents, chat and terminal |
| Help sheet listing every shortcut (`?`) | `packages/ui/src/HelpSheet.tsx` | missing |
| Refusals shown as the server said them, with what to do next | `packages/ui/src/Refusals.tsx`, `apps/web/src/writes/Refusals.ts` | planned: refusals name the missing edge |
| Writes go through an outbox keyed by the command id; nothing typed is lost; a write made offline is sent later | `apps/web/src/writes/Writes.ts` | planned: Storm rule |
| Kit: menus, context menu, popover, dialog, tooltip, table, tree, tabs, select, switch, progress ring, side by side | `packages/ui/src/*` | planned: Storm's own design system |
| Tokens with contrast pairs checked | `packages/ui/src/tokens/Contrast.ts`, `Pairs.ts` | planned: themeable tokens |

## Sync and adapters

| Capability | Macro | Storm |
| --- | --- | --- |
| One action definition gives the RPC, the MCP tool and the CLI command | `packages/kernel/src/Action.ts` | planned: `@storm/framework` |
| Relayed MCP tools (the router passes the caller's name) | `Action.relayedCommand`, `Action.mcpRelayedTools` | missing |
| Live change feeds resumed from a cursor | `Action.feed`, `packages/kernel/src/Log.ts` (`follow`) | planned: fact log and live streams |
| Outbox with retries, idempotency keys and the trace of the writer | `packages/kernel/src/Outbox.ts` | planned: work queue and outbox primitives |
| Content-addressed blobs for files | `packages/kernel/src/Blobs.ts` | partial: Artifacts stores files; content addressing not said |
| tk files import | `apps/tasks-cli/src/Import.ts` | planned: tk adapter |
| Linear, Jira, Slack | not in Macro | planned: Work adapters, Slack channel adapter |

## Anything else

| Capability | Macro | Storm |
| --- | --- | --- |
| Traces from the click to the outbox delivery, the page relaying its spans through the server | `packages/kernel/src/Telemetry.ts`, `apps/server/src/Telemetry.ts` | planned: Observability, run view |
| `/healthz` naming the commit | `packages/kernel/src/Health.ts` | missing |
| Merge to main deploys through CI and the homelab repo | `scripts/ci/publish`, `scripts/ci/reconcile` | missing: "no deploy job until the first app ships" |
| Storybook of every component and page state, served as its own image | `apps/stories`, `apps/stories-host` | partial: a docs page showing every component |

## Agents (in Macro's parity plan, not built)

`docs/parity/agents.md` plans these; none is built in Macro. Storm already covers most of them in its core.

| Capability | Macro | Storm |
| --- | --- | --- |
| A roster of agents with where each runs and its channels | AP-1 | planned: team strip, sidebar from the graph |
| Start or continue a session by mention, DM, assignment or routine; each prompt records where it came from | AT-1 to AT-7 | partial: Sessions and Comms; prompt origin not said |
| Session page: transcript with tool rows, compaction lines, details and references panel | AS-1 to AS-12 | planned: Conversation chat blocks |
| Prompts queued while a turn runs, listed and removable; stop; retry a failed prompt | AQ-1 to AQ-6 | partial: Chat `send`, `steer`, `interrupt`; the queue list is not drawn |
| Sessions list with status, rename, favourite, auto-archive when the terminal ends | AL-1 to AL-8 | planned: session history panel |
| Routines: schedule, run history, run now, pause, wait while busy, agents create them | AU-1 to AU-11 | planned: Automations, scheduler view |
| A session registers its PR and its ticket | AC-2, AC-3 | planned: work units and the agent's PR panel |
| Bots as service identities with a token | AB-1 | partial: Identity principals |
| Skills as a read-only index | AK-1 | planned: `effect/ai` Skill as data |
