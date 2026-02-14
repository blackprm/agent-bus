import { BusEngine } from "../core/engine.js";
import { BusEvent } from "../core/types.js";

export type EventHandler = (event: BusEvent) => void;

export class EventStream {
  private handlers: EventHandler[] = [];

  constructor(private engine: BusEngine) {
    const events = [
      "agent_registered", "agent_unregistered", "agent_status_changed",
      "message_queued", "message_delivered", "message_completed", "message_cancelled",
      "interrupt_sent", "tool_called",
    ];
    for (const evt of events) {
      engine.on(evt, (data: BusEvent) => {
        for (const handler of this.handlers) handler(data);
      });
    }
  }

  subscribe(handler: EventHandler): void {
    this.handlers.push(handler);
  }
}
