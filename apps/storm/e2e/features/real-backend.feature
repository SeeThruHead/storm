@real
Feature: Journeys on the real backend, with a Claude stand-in at the edge

  Background:
    Given a Storm on the real backend is running
    When I open the Storm on the real backend

  Scenario: A message to the PM is answered through its tool, in the chat and on the Timeline
    When I send "Ask storm-pm to answer through the real backend"
    Then "storm-pm" replies "Heard you through the real backend"
    When I open the Timeline
    Then the rows about "Heard you through the real backend" are, newest first:
      | actor    | kind    | text                                                |
      | storm-pm | Message | to storm-window: Heard you through the real backend |

  Scenario: An event the agent records shows on the Timeline under the kind the graph declares
    When I send "Ask storm-pm to raise a real risk"
    Then "storm-pm" has finished its turn
    And I open the Timeline
    Then the "Risk" kind counts 1
    And the rows about "The real backend could drop this risk" are, newest first:
      | actor    | kind | text                                  |
      | storm-pm | Risk | The real backend could drop this risk |

  Scenario: A question the PM asks me survives a server restart, and my answer reaches it
    When I send "Ask storm-pm to check the release with me"
    Then "storm-pm" asks me "Ship the release?"
    When the real Storm's server restarts
    And I reload the browser
    Then "storm-pm" asks me "Ship the release?"
    When I answer "Ship it" to "storm-pm"
    Then "storm-pm" replies "Shipping it, as you said"

  Scenario: A plain reply in the chat answers the PM's open question at once
    When I send "Ask storm-pm to check the release with me"
    Then "storm-pm" asks me "Ship the release?"
    When I send "Yes, ship it today"
    Then the question shows I answered "Yes, ship it today"
    And "storm-pm" says a message starting "Asked Shane about the release."
    And my message "Yes, ship it today" is in the chat exactly once

  Scenario: A message that has nothing to do with the open question still reaches the PM at once, and stays once across a reload and a restart
    When I send "Ask storm-pm to check the release with me"
    Then "storm-pm" asks me "Ship the release?"
    When I send "Unrelated: the coffee machine is fixed"
    Then the question shows I answered "Unrelated: the coffee machine is fixed"
    And "storm-pm" says a message starting "Asked Shane about the release."
    When I reload the browser
    Then my message "Unrelated: the coffee machine is fixed" is in the chat exactly once
    When the real Storm's server restarts
    And I reload the browser
    Then my message "Unrelated: the coffee machine is fixed" is in the chat exactly once

  Scenario: The chat and a shell both come back after the server restarts
    When I send "Ask storm-pm to answer through the real backend"
    Then "storm-pm" replies "Heard you through the real backend"
    When I open 1 terminal pane
    And I type "echo before-the-restart" in the last pane
    Then the last pane shows "before-the-restart"
    When the real Storm's server restarts
    And I reload the browser
    Then "storm-pm" replies "Heard you through the real backend"
    And the last pane shows "before-the-restart"
