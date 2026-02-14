import { AgentDescriptor, AgentRole, AgentType, AgentTransport, AgentStatus } from "./types.js";

export interface RegisterInput {
  name: string;
  role: AgentRole;
  type: AgentType;
  transport: AgentTransport;
  capabilities: string[];
  metadata?: Record<string, unknown>;
}

export class AgentRegistry {
  private agents = new Map<string, AgentDescriptor>();
  private counters = new Map<string, number>();

  register(input: RegisterInput): { agentId: string } {
    const count = this.counters.get(input.name) ?? 0;
    this.counters.set(input.name, count + 1);
    const agentId = `${input.name}-${count}`;

    const agent: AgentDescriptor = {
      agentId,
      name: input.name,
      role: input.role,
      type: input.type,
      transport: input.transport,
      capabilities: input.capabilities,
      status: "idle",
      lastHeartbeat: Date.now(),
      metadata: input.metadata,
    };
    this.agents.set(agentId, agent);
    return { agentId };
  }

  unregister(agentId: string): boolean {
    return this.agents.delete(agentId);
  }

  get(agentId: string): AgentDescriptor | undefined {
    return this.agents.get(agentId);
  }

  discover(capability?: string): AgentDescriptor[] {
    const all = [...this.agents.values()];
    if (!capability) return all;
    return all.filter((a) => a.capabilities.includes(capability));
  }

  listAll(): AgentDescriptor[] {
    return [...this.agents.values()];
  }

  touch(agentId: string): void {
    const agent = this.agents.get(agentId);
    if (agent) agent.lastHeartbeat = Date.now();
  }

  setStatus(agentId: string, status: AgentStatus): void {
    const agent = this.agents.get(agentId);
    if (agent) agent.status = status;
  }

  sweepOffline(timeoutMs: number): string[] {
    const now = Date.now();
    const offlined: string[] = [];
    for (const agent of this.agents.values()) {
      if (agent.status !== "offline" && now - agent.lastHeartbeat > timeoutMs) {
        agent.status = "offline";
        offlined.push(agent.agentId);
      }
    }
    return offlined;
  }
}
