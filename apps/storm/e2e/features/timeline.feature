Feature: Timeline

  Background:
    Given Storm is running
    When I open it

  Scenario: A message typed in the chat shows on the Timeline as it travels
    When I send "Ship the timeline"
    And I open the Timeline
    Then the rows about "Ship the timeline" are, newest first:
      | actor        | kind    | text                                       |
      | storm-queue  | Plan    | enqueued Ship the timeline                 |
      | storm-pm     | Message | to storm-lead: Ship the timeline           |
      | storm-pm     | Message | to storm-window: Got it: Ship the timeline |
      | storm-pm     | Decision | Answer "Ship the timeline" in the chat before passing it on |
      | Shane        | Message | through storm-window to storm-pm: Ship the timeline |
    When I show only the "Plan" kind
    Then the rows about "Ship the timeline" are, newest first:
      | actor       | kind | text                       |
      | storm-queue | Plan | enqueued Ship the timeline |
    When I show every kind again
    And I show only what "storm-pm" did
    Then the rows about "Ship the timeline" are, newest first:
      | actor    | kind     | text                                                        |
      | storm-pm | Message  | to storm-lead: Ship the timeline                            |
      | storm-pm | Message  | to storm-window: Got it: Ship the timeline                  |
      | storm-pm | Decision | Answer "Ship the timeline" in the chat before passing it on |
    When I show only what "Shane" did
    Then the rows about "Ship the timeline" are, newest first:
      | actor        | kind    | text                           |
      | Shane | Message | through storm-window to storm-pm: Ship the timeline |
    When I open the row "through storm-window to storm-pm: Ship the timeline"
    Then I see my message "Ship the timeline" in the chat

  Scenario: The timeline opened from a team shows that team, and Everything shows all of it
    When I send "Scope the timeline"
    And I press Ctrl+A then "T"
    Then the timeline level is "storm-pm"
    And the timeline has rows about "Scope the timeline"
    When I pick the "Everything" level
    Then the timeline level is "Everything"
    And the timeline has rows about "Scope the timeline"

  Scenario: An agent's decision waits under Decisions until Shane marks it, and the mark is kept
    When I send "Plan the risk review"
    And I open the Timeline
    And I show the Decisions
    Then the decision about "Plan the risk review" shows "Why: Shane is waiting in the window"
    And the decision about "Plan the risk review" offers the marks "fine, question, terrible"
    When I mark the decision about "Plan the risk review" "terrible"
    Then the decision about "Plan the risk review" is marked "terrible"
    When I reload the browser
    And I open the Timeline
    And I show the Decisions
    Then the decision about "Plan the risk review" is marked "terrible"
    When I mark the decision about "Plan the risk review" "fine"
    Then no decision about "Plan the risk review" is listed
    When I leave the Decisions
    And I show only the "Risk" kind
    Then the risk about "Plan the risk review" offers the marks "watching, handled"

  Scenario: A message reaches a Timeline open elsewhere within the hop budget, and a paused Timeline holds new rows until I jump to now
    Given the Timeline is open in another window
    When I send "Watch it arrive"
    Then within the hop budget the other window's Timeline shows "through storm-window to storm-pm: Watch it arrive"
    When I pause the other window's Timeline
    And I send "Hold it back"
    Then the other window's Timeline offers new rows and shows no row about "Hold it back"
    When I jump to now in the other window's Timeline
    Then the other window's Timeline shows "through storm-window to storm-pm: Hold it back"

  Scenario: A Timeline following live keeps the row I am reading in place when new rows arrive above it
    Given the Timeline is open in another window
    When I scroll the other window's Timeline down to an older row
    And I send "Arrive above"
    Then once "through storm-window to storm-pm: Arrive above" arrives, the row I was reading in the other window's Timeline has not moved

  Scenario: Shane is one person on the Timeline, whichever name a row was stored under
    When I send "Count me once"
    And I open the Timeline
    Then "Shane" is listed once under Who, and "shane" is not
    When I show only what "Shane" did
    Then the Timeline shows a row "to storm-pm: Can the sidebar ship today?"
    And the Timeline shows a row "through storm-window to storm-pm: Count me once"
    And every row on the Timeline is by "Shane"
