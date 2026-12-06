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
