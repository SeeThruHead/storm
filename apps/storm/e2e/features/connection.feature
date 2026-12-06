Feature: One connection to the server

  Background:
    Given Storm is running
    And the line to the server can be cut
    When I open it

  Scenario: After the connection drops, the browser reconnects and the chat answers again
    When the line to the server is cut and comes back
    And I send "After the drop"
    Then "storm-pm" replies "Got it: After the drop"

  Scenario: A second Storm tab in the same browser leaves the chat answering
    When I open Storm in a second tab
    And I send "From the first tab"
    Then "storm-pm" replies "Got it: From the first tab"
