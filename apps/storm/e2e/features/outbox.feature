Feature: Nothing I send is lost

  Background:
    Given a Storm of its own is running
    And the line to the server can be cut
    When I open my own Storm

  Scenario: A message whose answer was lost is sent again on its own and arrives once
    When the answer to my next "SendFromWindow" is lost
    And I type "Sent while its answer was lost" and press Enter
    Then nothing is waiting to send
    And my message "Sent while its answer was lost" is in the chat exactly once
    And "storm-pm" replies "Got it: Sent while its answer was lost" exactly once
    And nothing has failed to send

  Scenario: A message sent just before a reload is in the chat once and arrives once
    When I type "Sent then reloaded" and press Enter
    And I reload the browser
    Then my message "Sent then reloaded" is in the chat exactly once
    And "storm-pm" replies "Got it: Sent then reloaded" exactly once

  Scenario: A message sent while the line is down shows at once and arrives once the line is back, and stays once after a reload
    When the line to the server goes down
    And I type "Sent while the line was down" and press Enter
    Then my message "Sent while the line was down" shows once, as sending
    When the line to the server comes back
    Then my message "Sent while the line was down" is in the chat exactly once
    Then "storm-pm" replies "Got it: Sent while the line was down" exactly once
    When I reload the browser
    Then my message "Sent while the line was down" is in the chat exactly once
    And "storm-pm" replies "Got it: Sent while the line was down" exactly once

  Scenario: A pane opened while its answer was lost starts one terminal
    When the answer to my next "StartTerminal" is lost
    And I press Ctrl+A
    And I press "%"
    Then a terminal pane is open
    And nothing is waiting to send
    And Storm runs exactly one terminal
    And nothing has failed to send

  Scenario: An answer to a question whose reply was lost reaches the agent once
    Then "storm-pm" asks "Which should I build first, the message rail or the composer?"
    When the answer to my next "AnswerQuestion" is lost
    And I answer "The composer"
    Then the question shows I answered "The composer"
    And nothing is waiting to send
    And nothing has failed to send

  Scenario: A mark whose answer was lost is saved once
    When I send "Plan the risk review"
    And I open the Timeline
    And I show the Decisions
    And the answer to my next "MarkEvent" is lost
    And I mark the decision about "Plan the risk review" "terrible"
    Then the decision about "Plan the risk review" is marked "terrible"
    And nothing has failed to send
    When I reload the browser
    And I open the Timeline
    And I show the Decisions
    Then the decision about "Plan the risk review" is marked "terrible"

  Scenario: A settings change made while the line is down is saved once it comes back, even across a reload
    When the line to the server goes down
    And I press Ctrl+A
    And I press "l"
    Then the shell is in the "light" theme
    When I reload the browser
    And the line to the server comes back
    Then the shell is in the "light" theme
    And Storm opened in another window is in the "light" theme

  Scenario: A message left on its way by a closed tab is sent once by the tab that takes over
    When my own Storm is open in a second tab
    And the answer to my next "SendFromWindow" never comes
    And I type "Sent by the tab that was closed" and press Enter
    And I close the first tab once Storm has answered
    Then in the second tab my message "Sent by the tab that was closed" is in the chat exactly once
    And in the second tab nothing is waiting to send

  Scenario: A message Storm refused is sent once when I retry it
    When Storm refuses my next "SendFromWindow"
    And I type "Refused, then retried" and press Enter
    Then "Message from storm-window" shows as failed: "The message could not be delivered."
    When I press "Retry" on "Message from storm-window"
    Then my message "Refused, then retried" is in the chat exactly once
    And nothing has failed to send

  Scenario: A message Storm refused is gone once I discard it
    When Storm refuses my next "SendFromWindow"
    And I type "Refused, then discarded" and press Enter
    Then "Message from storm-window" shows as failed: "The message could not be delivered."
    When I press "Discard" on "Message from storm-window"
    Then nothing has failed to send
    And my message "Refused, then discarded" is not in the chat
