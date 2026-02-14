import blessed from "blessed";
import { BusEngine } from "../core/engine.js";
import { EventStream } from "./event-stream.js";
import { createAgentsPanel, updateAgentsPanel } from "./panels/agents-panel.js";
import { createQueuePanel, updateQueuePanel } from "./panels/queue-panel.js";
import { createLogPanel, appendLogEvent } from "./panels/log-panel.js";

export function startTUI(engine: BusEngine): void {
  const screen = blessed.screen({
    smartCSR: true,
    title: "AgentBus Dashboard",
    fullUnicode: true,
  });

  // Create panels
  const agentsPanel = createAgentsPanel(engine);
  const queuePanel = createQueuePanel(engine);
  const logPanel = createLogPanel();

  // Status bar
  const statusBar = blessed.box({
    bottom: 0,
    left: 0,
    width: "100%",
    height: 1,
    content: " {bold}Tab{/bold}:Switch Panel | {bold}i{/bold}:Interrupt | {bold}s{/bold}:Suspend | {bold}r{/bold}:Resume | {bold}d{/bold}:Deregister | {bold}q{/bold}:Quit",
    tags: true,
    style: {
      bg: "blue",
      fg: "white",
    },
  });

  // Title bar
  const titleBar = blessed.box({
    top: 0,
    left: 0,
    width: "100%",
    height: 1,
    content: " {bold}AgentBus Dashboard{/bold} — Heterogeneous Multi-Agent Collaboration System",
    tags: true,
    style: {
      bg: "cyan",
      fg: "black",
    },
  });

  // Adjust panel positions for title bar
  agentsPanel.top = 1;
  agentsPanel.height = "28%";
  queuePanel.top = "30%";
  logPanel.top = "60%";
  logPanel.height = "38%";

  screen.append(titleBar);
  screen.append(agentsPanel);
  screen.append(queuePanel);
  screen.append(logPanel);
  screen.append(statusBar);

  // Panel focus cycling
  const panels = [agentsPanel, queuePanel, logPanel];
  let focusIndex = 0;
  panels[focusIndex].focus();

  screen.key(["tab"], () => {
    focusIndex = (focusIndex + 1) % panels.length;
    panels[focusIndex].focus();
    screen.render();
  });

  // Quit
  screen.key(["q", "C-c"], () => {
    screen.destroy();
    process.exit(0);
  });

  // Subscribe to events
  const eventStream = new EventStream(engine);
  eventStream.subscribe((event) => {
    appendLogEvent(logPanel, event);
    updateAgentsPanel(agentsPanel, engine);
    updateQueuePanel(queuePanel, engine);
    screen.render();
  });

  // Initial render
  updateAgentsPanel(agentsPanel, engine);
  updateQueuePanel(queuePanel, engine);
  screen.render();
}
