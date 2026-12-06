Feature: A fixed workload for the timing budgets

  @slow
  Scenario: Forty messages to the PM each get a reply, so their hops and turns are judged by a clear margin
    Given a Storm of its own is running
    When I open my own Storm
    And I send 40 numbered messages one after another
    Then "storm-pm" has replied to all 40
