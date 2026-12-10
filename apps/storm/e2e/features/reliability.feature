Feature: The chat shows each message once, in one order that never changes

  Scenario: Ten messages sent fast each show once, in order, and read the same after a reload
    Given a Storm of its own is running
    When I open my own Storm
    And I send 10 numbered messages one after another
    Then the chat holds each of the 10 messages and replies exactly once, in the order sent
    When I reload the page
    Then the chat reads exactly as it did before the reload

  Scenario: A reload while the replies are still coming loses nothing and repeats nothing
    Given a Storm of its own is running
    When I open my own Storm
    And I send 10 numbered messages one after another
    And I reload the page at once
    Then the chat holds each of the 10 messages and replies exactly once, in the order sent
    When I reload the page
    Then the chat reads exactly as it did before the reload

  Scenario: Two tabs show the same chat, once, in the same order
    Given a Storm of its own is running
    When I open my own Storm
    And I open my own Storm in a second tab
    And I send 10 numbered messages from the second tab
    Then the chat holds each of the 10 messages and replies exactly once, in the order sent
    And the second tab's chat reads exactly as the first
