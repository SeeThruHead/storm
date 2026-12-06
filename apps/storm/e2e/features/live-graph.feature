Feature: Watching the team graph live

  Background:
    Given Storm is running
    When I open it

  Scenario: A message to the PM travels the graph and lands in the queue
    Given the live graph is open in another window
    When I send "Plan the live graph"
    Then the live graph shows a message moving from "storm-window" to "storm-pm"
    And the live graph shows a message moving from "storm-pm" to "storm-lead"
    And the "storm-queue" node lists "Plan the live graph, waiting"
