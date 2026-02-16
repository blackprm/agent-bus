// src/core/types.ts

export type AgentRole = "leader" | "worker";
export type AgentType = "ai-cli" | "script" | "http-service";
export type AgentTransport = "streamable-http" | "stdio";
export type AgentStatus = "idle" | "busy" | "suspended" | "offline";

export interface AgentDescriptor {
  agentId: string;
  name: string;
  role: AgentRole;
  type: AgentType;
  transport: AgentTransport;
  capabilities: string[];
  status: AgentStatus;
  lastHeartbeat: number;
  metadata?: Record<string, unknown>;
}

export type MessageType = "task" | "result" | "progress" | "query";
export type MessageStatus = "queued" | "delivered" | "completed" | "expired" | "cancelled";

export interface MessagePayload {
  action: string;
  body: string;
  format: "text" | "json" | "diff";
  attachments?: string[];
}

export interface BusMessage {
  msgId: string;
  type: MessageType;
  from: string;
  to: string;
  priority: number;
  payload: MessagePayload;
  correlationId?: string;
  ttl: number;
  createdAt: number;
  status: MessageStatus;
}

export type Signal = "INT" | "SUSPEND" | "RESUME" | "PREEMPT" | "TRAP";

export interface Interrupt {
  irqId: string;
  signal: Signal;
  from: string;
  target: string;
  reason: string;
  context?: unknown;
  relatedMsgId?: string;
  timestamp: number;
}

export interface BusPending {
  pending_tasks: number;
  pending_interrupts: number;
  next: {
    msgId: string;
    from: string;
    action: string;
    preview: string;
  } | null;
  interrupt: Interrupt | null;
}

export interface BusEvent {
  type: "agent_registered" | "agent_unregistered" | "agent_status_changed"
    | "message_queued" | "message_delivered" | "message_completed" | "message_cancelled" | "message_progress"
    | "interrupt_sent" | "tool_called";
  timestamp: number;
  data: Record<string, unknown>;
}
