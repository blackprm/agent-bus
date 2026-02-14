import blessed from "blessed";
import { BusEngine } from "../../core/engine.js";

export function createAgentsPanel(engine: BusEngine): blessed.Widgets.ListElement {
  const list = blessed.list({
    label: " Agents (Address Bus) ",
    top: 0,
    left: 0,
    width: "100%",
    height: "30%",
    border: { type: "line" },
    style: {
      border: { fg: "cyan" },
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

export function updateAgentsPanel(list: blessed.Widgets.ListElement, engine: BusEngine): void {
  const agents = engine.registry.listAll();
  const header = " {bold}ID{/bold}                    {bold}Role{/bold}    {bold}Status{/bold}   {bold}Transport{/bold}        {bold}Capabilities{/bold}";
  const items = agents.map((a) => {
    const statusColor = a.status === "idle" ? "green" : a.status === "busy" ? "yellow" : a.status === "offline" ? "red" : "magenta";
    return ` ${a.agentId.padEnd(22)} ${a.role.padEnd(8)} {${statusColor}-fg}${a.status.padEnd(10)}{/${statusColor}-fg} ${a.transport.padEnd(16)} ${a.capabilities.join(", ")}`;
  });
  list.setItems([header, ...items]);
}
