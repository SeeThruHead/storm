Feature: Inbox

  Background:
    Given Storm is running
    When I open it

  Scenario: Marking an item done takes it out of Open and into Done
    When I open the Inbox
    Then the inbox shows "how many retries before a work-queue item dead-letters"
    When I pick the inbox item "how many retries before a work-queue item dead-letters"
    And I press "d" in the inbox list
    Then the inbox does not show "how many retries before a work-queue item dead-letters"
    When I show the "Done" inbox items
    Then the inbox shows "how many retries before a work-queue item dead-letters"

  Scenario: The inbox's letter keys do nothing while I type in the composer
    When I open the Inbox
    And I pick the inbox item "restart the Gitea runner with the new token"
    And I pick "storm-pm" in the sidebar
    And I type "draft summary" in the composer
    And I open the Inbox
    Then the inbox shows "restart the Gitea runner with the new token"
