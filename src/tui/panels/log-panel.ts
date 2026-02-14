import blessed from "blessed";
import { BusEvent } from "../../core/types.js";

export function createLogPanel(): blessed.Widgets.Log {
  const log = blessed.log({
    label: " Event Log (Control Bus) ",
    top: "60%",
    left: 0,
    width: "100%",
    height: "35%",
    border: { type: "line" },
    style: {
      border: { fg: "magenta" },
      fg: "white",
    },
    scrollable: true,
    scrollbar: {
      style: { bg: "white" },
    },
    tags: true,
  });

  return log;
}

export function appendLogEvent(log: blessed.Widgets.Log, event: BusEvent): void {
  const time = new Date(event.timestamp).toLocaleTimeString();
  const colorMap: Record<string, string> = {
    agent_registered: "green",
    agent_unregistered: "red",
    agent_status_changed: "yellow",
    message_queued: "cyan",
    message_delivered: "yellow",
    message_completed: "green",
    message_cancelled: "red",
    interrupt_sent: "magenta",
    tool_called: "white",
  };
  const color = colorMap[event.type] ?? "white";
  const data = JSON.stringify(event.data);
  log.log(`{gray-fg}${time}{/gray-fg} {${color}-fg}${event.type}{/${color}-fg} ${data}`);
}
