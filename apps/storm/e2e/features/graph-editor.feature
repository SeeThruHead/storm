Feature: Editing the team graph

  Background:
    Given a Storm of its own is running
    When I open my own Storm

  Scenario: An agent added in the graph editor gets a card, and the next message from the leader takes the new edge to it
    Given the live graph is open in another window
    When I open the graph editor
    And I add an agent "media-helper" to the "Media" team as "worker"
    And I connect "media-pm" to "media-helper" with "talks to"
    And I pick "media-pm" in the sidebar
    Then the team strip has a card for "media-helper"
    When I send "Hand this to the helper"
    Then the live graph shows a message on its way from "media-pm" to "media-helper"

  Scenario: Removing a node with a letter waiting asks first, and undo brings it back with its edge
    Given the live graph is open in another window
    When I open the graph editor
    And I add an agent "media-reader" to the "Media" team as "reader"
    And I connect "media-pm" to "media-reader" with "talks to"
    And I pick "media-pm" in the sidebar
    And I send "Read this when you can"
    Then the live graph shows a message on its way from "media-pm" to "media-reader"
    When I open the graph editor
    And I pick "media-reader" in the graph editor
    And I press "Delete" in the graph editor's node list
    Then I am asked first because "media-reader has 1 letter waiting"
    When I choose "Remove anyway"
    Then the graph editor does not list "media-reader"
    When I press "u" in the graph editor's node list
    Then the graph editor lists "media-reader"
    And the graph has "media-pm" talking to "media-reader"
