import { EventEmitter } from "node:events";
import { AgentRegistry, RegisterInput } from "./registry.js";
import { MessageQueue, CompletionData } from "./queue.js";
import { IRQController, SendInterruptInput } from "./irq.js";
import { BusMessage, Interrupt, BusPending, BusEvent, AgentDescriptor } from "./types.js";

export interface SendInput {
  from: string;
  to: string;
  action: string;
  body: string;
  priority?: number;
  format?: "text" | "json" | "diff";
  attachments?: string[];
  correlationId?: string;
  ttl?: number;
}

export interface PollResult {
  messages: BusMessage[];
  interrupts: Interrupt[];
}

export class BusEngine extends EventEmitter {
  readonly registry = new AgentRegistry();
  readonly queue = new MessageQueue();
  readonly irq = new IRQController();

  register(input: RegisterInput): { agentId: string } {
    const result = this.registry.register(input);
    this.emit("agent_registered", { type: "agent_registered", timestamp: Date.now(), data: { agentId: result.agentId } } satisfies BusEvent);
    return result;
  }

  unregister(agentId: string): boolean {
    const ok = this.registry.unregister(agentId);
    if (ok) this.emit("agent_unregistered", { type: "agent_unregistered", timestamp: Date.now(), data: { agentId } } satisfies BusEvent);
    return ok;
  }

  getAgent(agentId: string): AgentDescriptor | undefined {
    return this.registry.get(agentId);
  }

  discover(capability?: string): AgentDescriptor[] {
    return this.registry.discover(capability);
  }

  heartbeat(agentId: string): { ack: boolean; timestamp: number } {
    this.registry.touch(agentId);
    return { ack: true, timestamp: Date.now() };
  }

  send(input: SendInput): { msgId: string } {
    const result = this.queue.enqueue({
      from: input.from,
      to: input.to,
      type: "task",
      priority: input.priority ?? 5,
      payload: {
        action: input.action,
        body: input.body,
        format: input.format ?? "text",
        attachments: input.attachments,
      },
      correlationId: input.correlationId,
      ttl: input.ttl,
    });
    this.emit("message_queued", { type: "message_queued", timestamp: Date.now(), data: { msgId: result.msgId, from: input.from, to: input.to } } satisfies BusEvent);
    return result;
  }

  poll(agentId: string): PollResult {
    this.registry.touch(agentId);
    const messages = this.queue.poll(agentId);
    const interrupts = this.irq.poll(agentId);
    if (messages.length > 0) {
      this.registry.setStatus(agentId, "busy");
    }
    return { messages, interrupts };
  }

  report(data: { msgId: string; result: string; exitCode: number; changedFiles?: string[] }): { ack: boolean } {
    const msg = this.queue.getMessage(data.msgId);
    this.queue.complete(data.msgId, data);

    // Emit event with message sender/receiver info for SSE routing
    this.emit("message_completed", {
      type: "message_completed",
      timestamp: Date.now(),
      data: {
        msgId: data.msgId,
        from: msg?.from,
        to: msg?.to,
        exitCode: data.exitCode
      }
    } satisfies BusEvent);

    return { ack: true };
  }

  progress(msgId: string, percent: number, log: string): { ack: boolean } {
    const msg = this.queue.getMessage(msgId);
    this.queue.progress(msgId, percent, log);

    // Emit event for progress updates (Leader can subscribe to track progress)
    this.emit("message_progress", {
      type: "message_progress",
      timestamp: Date.now(),
      data: {
        msgId,
        from: msg?.from,
        to: msg?.to,
        percent,
        log
      }
    } satisfies BusEvent);

    return { ack: true };
  }

  interrupt(input: SendInterruptInput): { irqId: string } {
    const result = this.irq.send(input);
    if (input.signal === "INT" && input.relatedMsgId) {
      this.queue.cancel(input.relatedMsgId);
    }
    this.emit("interrupt_sent", { type: "interrupt_sent", timestamp: Date.now(), data: { irqId: result.irqId, signal: input.signal, target: input.target } } satisfies BusEvent);
    return result;
  }

  getMessage(msgId: string) {
    return this.queue.getMessage(msgId);
  }

  peekPending(agentId: string): BusPending {
    const messages = this.queue.peek(agentId);
    const interrupts = this.irq.peek(agentId);
    const next = messages[0]
      ? {
          msgId: messages[0].msgId,
          from: messages[0].from,
          action: messages[0].payload.action,
          preview: messages[0].payload.body.slice(0, 100),
        }
      : null;
    return {
      pending_tasks: messages.length,
      pending_interrupts: interrupts.length,
      next,
      interrupt: interrupts[0] ?? null,
    };
  }
}
