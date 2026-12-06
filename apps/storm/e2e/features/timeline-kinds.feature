Feature: The Timeline's kinds come from the graph

  Background:
    Given a Storm of its own is running
    When I open my own Storm

  Scenario: A kind the graph declares gets a filter with its count, and picking it shows only its rows
    When I send "Weigh the risk of shipping Friday"
    And I open the Timeline
    Then the "Risk" kind counts 1
    When I show only the "Risk" kind
    Then every row shown is a "Risk"
    And the rows about "Weigh the risk of shipping Friday" are, newest first:
      | actor    | kind | text                                               |
      | storm-pm | Risk | This could slip: Weigh the risk of shipping Friday |
