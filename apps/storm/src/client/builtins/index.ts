import type { Registry } from "../shell/Component.ts"
import { AgentPanel } from "./AgentPanel.tsx"
import { Chat } from "./Chat.tsx"
import { ColumnsLayout } from "./Columns.tsx"
import { GraphEditor } from "./GraphEditor.tsx"
import { Header } from "./Header.tsx"
import { Inbox } from "./Inbox.tsx"
import { Settings } from "./Settings.tsx"
import { LiveGraph } from "./LiveGraph.tsx"
import { ThothGraph } from "./ThothGraph.tsx"
import { Main } from "./Main.tsx"
import { PerformancePanel } from "./PerformancePanel.tsx"
import { Pages } from "./Pages.tsx"
import { Sidebar } from "./Sidebar.tsx"
import { Strip } from "./Strip.tsx"
import { Timeline } from "./Timeline.tsx"
import { TerminalPane } from "./TerminalPane.tsx"

export const builtins: Registry = [
  ColumnsLayout,
  Sidebar,
  Pages,
  Header,
  Strip,
  Main,
  Chat,
  AgentPanel,
  TerminalPane,
  Timeline,
  Inbox,
  Settings,
  LiveGraph,
  ThothGraph,
  GraphEditor,
  PerformancePanel
].map((component) => component.registered)
