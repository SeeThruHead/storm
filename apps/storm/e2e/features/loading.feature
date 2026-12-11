Feature: A page shows what it holds in one go

  Scenario: A hard refresh of a chat with two hundred messages shows them all at once
    Given a Storm of its own is running
    When I send 100 messages to storm-pm and each is answered
    And I hard-refresh the chat
    Then every message appears in one step within 1500 ms, with no layout shift and nothing busy after

  Scenario: Over a slow link, a chat with two hundred messages still opens all at once, in the order they were said
    Given a Storm of its own is running
    When I send 100 messages to storm-pm and each is answered
    And I hard-refresh the chat over a slow link
    Then every message appears in one step, in the order it had before, and nothing moves after

  Scenario Outline: A hard refresh of the <page> page shows what it held in one step
    Given a Storm of its own is running
    When I have the "<page>" page open with everything on it
    And I hard-refresh that page
    Then everything it showed before appears in one step within 1500 ms, with no layout shift and nothing busy after

    Examples:
      | page     |
      | Graph    |
      | Timeline |
