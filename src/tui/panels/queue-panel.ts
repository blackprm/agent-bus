import blessed from "blessed";
import { BusEngine } from "../../core/engine.js";

export function createQueuePanel(engine: BusEngine): blessed.Widgets.ListElement {
  const list = blessed.list({
    label: " Message Queue (Data Bus) ",
    top: "30%",
    left: 0,
    width: "100%",
    height: "30%",
    border: { type: "line" },
    style: {
      border: { fg: "yellow" },
      selected: { bg: "blue" },
      item: { fg: "white" },
    },
    keys: true,
    vi: true,
    scrollable: true,
    tags: true,
  });

  return list;
}

export function updateQueuePanel(list: blessed.Widgets.ListElement, engine: BusEngine): void {
  const messages = engine.queue.listAll();
  const header = " {bold}MsgID{/bold}                              {bold}From{/bold}            {bold}To{/bold}              {bold}Action{/bold}          {bold}Pri{/bold} {bold}Status{/bold}";
  const items = messages.map((m) => {
    const statusColor = m.status === "queued" ? "cyan" : m.status === "delivered" ? "yellow" : m.status === "completed" ? "green" : "red";
    return ` ${m.msgId.slice(0, 32).padEnd(34)} ${m.from.padEnd(16)} ${m.to.padEnd(16)} ${m.payload.action.padEnd(16)} ${String(m.priority).padEnd(4)} {${statusColor}-fg}${m.status}{/${statusColor}-fg}`;
  });
  list.setItems([header, ...items]);
}
