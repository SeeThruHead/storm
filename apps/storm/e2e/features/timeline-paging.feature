Feature: Paging back through a long Timeline

  Background:
    Given a Storm with seeded events is running
    When I open the seeded Storm
    And I open the Timeline

  @slow
  Scenario: Scrolling back through more than two pages shows every event once, newest first, and each kind counts what it lists
    When I show the Timeline's "All time"
    And I scroll the Timeline back to its start
    Then every seeded event is listed exactly once, newest first
    And the "Message" kind counts exactly the rows it lists
    And the "Plan" kind counts exactly the rows it lists
    When I show the Timeline's "Last hour"
    And I scroll the Timeline back to its start
    Then the "Message" kind counts exactly the rows it lists
    And the "Plan" kind counts exactly the rows it lists
