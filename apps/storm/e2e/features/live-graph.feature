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

  Scenario: On a device that asks for less motion, the live graph counts messages on their edges instead of moving them
    Given the live graph is open in another window on a device that asks for less motion
    When I send "Count it on the edge"
    Then the live graph shows a message moving from "storm-window" to "storm-pm"
    And the live graph counts messages on its edges and draws nothing travelling

  Scenario: Each node on the Graph page shows which primitive it is
    When I open the Graph page
    Then the live graph shows each node as its kind:
      | node               | kind         |
      | shane              | Human        |
      | storm-window       | Window       |
      | storm-pm           | Agent        |
      | storm-workers      | Runners      |
      | storm-queue        | DurableQueue |
      | pr                 | Workflow     |
      | nightly            | Cron         |
      | storm-worker-3-dev | Terminal     |

  Scenario: A keyboard user can reach the live graph, and axe finds nothing wrong on the Graph page
    When I open the Graph page
    Then axe finds no accessibility problems on the page
    When I tab to the live graph
    Then the live graph has the focus

  Scenario Outline: The whole graph fits its panel, with no scrollbars and no label cut off
    Given the window is <width> by <height>
    When I open the Graph page
    Then the page does not scroll
    And the live graph does not scroll and every node and edge label is inside it

    Examples:
      | width | height |
      | 1280  | 720    |
      | 1512  | 860    |
      | 1920  | 1080   |
