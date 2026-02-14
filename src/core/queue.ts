import { BusMessage, MessageType, MessagePayload, MessageStatus } from "./types.js";
import { generateMsgId } from "../utils/id-gen.js";

export interface EnqueueInput {
  from: string;
  to: string;
  type: MessageType;
  priority: number;
  payload: MessagePayload;
  correlationId?: string;
  ttl?: number;
}

export interface CompletionData {
  result: string;
  exitCode: number;
  changedFiles?: string[];
}

export interface StoredMessage extends BusMessage {
  progress?: number;
  progressLog?: string;
  completionData?: CompletionData;
}

export class MessageQueue {
  private messages = new Map<string, StoredMessage>();

  enqueue(input: EnqueueInput): { msgId: string } {
    const msgId = generateMsgId();
    const msg: StoredMessage = {
      msgId,
      type: input.type,
      from: input.from,
      to: input.to,
      priority: input.priority,
      payload: input.payload,
      correlationId: input.correlationId,
      ttl: input.ttl ?? 300_000,
      createdAt: Date.now(),
      status: "queued",
    };
    this.messages.set(msgId, msg);
    return { msgId };
  }

  poll(agentId: string): BusMessage[] {
    const pending = this.getPending(agentId);
    for (const msg of pending) {
      msg.status = "delivered";
    }
    return pending;
  }

  peek(agentId: string): BusMessage[] {
    return this.getPending(agentId);
  }

  complete(msgId: string, data: CompletionData): boolean {
    const msg = this.messages.get(msgId);
    if (!msg) return false;
    msg.status = "completed";
    msg.completionData = data;
    return true;
  }

  cancel(msgId: string): boolean {
    const msg = this.messages.get(msgId);
    if (!msg) return false;
    msg.status = "cancelled";
    return true;
  }

  progress(msgId: string, percent: number, log: string): boolean {
    const msg = this.messages.get(msgId);
    if (!msg) return false;
    msg.progress = percent;
    msg.progressLog = log;
    return true;
  }

  getMessage(msgId: string): StoredMessage | undefined {
    return this.messages.get(msgId);
  }

  listAll(): StoredMessage[] {
    return [...this.messages.values()];
  }

  sweepExpired(): string[] {
    const now = Date.now();
    const expired: string[] = [];
    for (const msg of this.messages.values()) {
      if (msg.status === "queued" && now - msg.createdAt > msg.ttl) {
        msg.status = "expired";
        expired.push(msg.msgId);
      }
    }
    return expired;
  }

  private getPending(agentId: string): StoredMessage[] {
    return [...this.messages.values()]
      .filter((m) => m.to === agentId && m.status === "queued")
      .sort((a, b) => b.priority - a.priority);
  }
}
