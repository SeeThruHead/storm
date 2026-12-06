Feature: A fixed workload for the timing budgets

  Scenario: Forty messages to the PM each get a reply, so their hops and turns are judged by a clear margin
    Given each of the 40 messages may take 3 seconds to send and answer, so the scenario gets that long
    And a Storm of its own is running
    When I open my own Storm
    And I send 40 numbered messages one after another
    Then "storm-pm" has replied to all 40
