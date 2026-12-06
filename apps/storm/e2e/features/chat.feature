Feature: Chatting with a leader

  Background:
    Given a Storm of its own is running
    When I open my own Storm

  Scenario: A message is sent and the reply streams in
    Then the composer asks for a message to "storm-pm"
    When I send "Plan the chat screen"
    Then I see my message "Plan the chat screen" in the chat
    And "storm-pm" replies "Got it: Plan the chat screen"
    And "storm-pm" has the same face in the chat as on the team strip

  Scenario: Jumping between my messages by keyboard
    When I send "First question"
    And I send "Second question"
    Then the rail lists exactly "First question, Second question"
    When I press Ctrl+A then "["
    Then the rail marks "First question" as current
    When I press Ctrl+A then "]"
    Then the rail marks "Second question" as current

  Scenario: Jumping back by keyboard to a message sent before a reload
    When I send "Sent before the reload"
    And I reload the browser
    And I send "Sent after the reload"
    Then the rail lists exactly "Sent before the reload, Sent after the reload"
    When I press Ctrl+A then "["
    Then the rail marks "Sent before the reload" as current
    Then the rail marks "Sent before the reload" as current

  Scenario: A card on the team strip opens that agent's own chat
    When I send "Only for the PM"
    And I open "storm-lead"'s card on the team strip
    Then the chat is with "storm-lead"
    And I do not see my message "Only for the PM" in the chat
    And I can read along but not send
    When I open "storm-pm"'s card on the team strip
    Then the chat is with "storm-pm"
    And I see my message "Only for the PM" in the chat

  Scenario: Answering a question an agent asked
    Then "storm-pm" asks "Which should I build first, the message rail or the composer?"
    When I answer "The composer"
    Then the question shows I answered "The composer"

  Scenario: Storing a secret an agent asked for
    When I store "gitea-value-8c41f" as the "Gitea token"
    Then the secret request says the "Gitea token" is stored
    And "gitea-value-8c41f" is nowhere in the page

  Scenario: The leader's talk with its team is folded away
    Then I see a folded "Talk with storm-lead" card in the chat
    When I open the "Talk with storm-lead" card
    Then it shows "storm-lead to storm-pm" saying "On it, after the rail lands"

  Scenario: What the leader sent is one message, its send and narration folded behind it
    Then "storm-pm" says a message starting "The rail goes first."
    And I see a folded "tell_storm_window" card in the chat
    And no message says "I replied to storm-window with the plan's path."
    When I open the "tell_storm_window" card
    Then it shows "note" saying "I replied to storm-window with the plan's path."
    And nothing in the chat runs past its right edge

  Scenario: An image an agent shared opens full size
    Then I see the image "Chat screen sketch" in the chat
    When I open the image "Chat screen sketch"
    Then a dialog shows "Chat screen sketch" full size
    When I press Escape
    Then no dialog is open

  Scenario: The sidebar entry is its leader, and opens the leader's chat
    Then the current sidebar entry shows "storm-pm" with its face
    When I pick "homelab-keeper" in the sidebar
    And I pick "storm-pm" in the sidebar
    Then the chat is with "storm-pm"

  Scenario: The same words sent twice are two messages and two replies, before and after a reload
    When I send "Same again"
    And "storm-pm" replies "Got it: Same again"
    And I send "Same again"
    Then I see my message "Same again" in the chat 2 times
    And "storm-pm" says "Got it: Same again" 2 times
    When I reload the browser
    Then I see my message "Same again" in the chat 2 times
    And "storm-pm" says "Got it: Same again" 2 times
