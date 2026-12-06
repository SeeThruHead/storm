Feature: Settings

  Background:
    Given a Storm of its own is running
    When I open my own Storm

  Scenario: Hiding teams in the mapping takes them out of the sidebar
    Then the sidebar shows "homelab-keeper"
    When I open Settings
    And I place "Nodes that are a team" in the sidebar as "hidden"
    And I save the mapping
    Then the sidebar does not show "homelab-keeper"

  Scenario: The theme I pick follows me to another window
    When I open Settings
    And I pick the "Light" theme in Settings
    Then the shell is in the "light" theme
    And Storm opened in another window is in the "light" theme

  Scenario: Switching to light carries the theme's text colour into every slot
    When I press Ctrl+A
    And I press "l"
    Then the shell is in the "light" theme
    And the agent panel's sessions use the theme's text colour
