import type { Registry } from "../shell/Component.ts"
import { agentPanel } from "./AgentPanel.ts"
import { chat } from "./Chat.ts"
import { columnsLayout } from "./Columns.ts"
import { graphEditor } from "./GraphEditor.ts"
import { header } from "./Header.ts"
import { inbox } from "./Inbox.ts"
import { settings } from "./Settings.ts"
import { liveGraph } from "./LiveGraph.ts"
import { main } from "./Main.ts"
import { performancePanel } from "./PerformancePanel.ts"
import { pagesNav } from "./Pages.ts"
import { sidebar } from "./Sidebar.ts"
import { strip } from "./Strip.ts"
import { timeline } from "./Timeline.ts"
import { terminalPane } from "./TerminalPane.ts"

export const builtins: Registry = [
  columnsLayout,
  sidebar,
  pagesNav,
  header,
  strip,
  main,
  chat,
  agentPanel,
  terminalPane,
  timeline,
  inbox,
  settings,
  liveGraph,
  graphEditor,
  performancePanel
]
