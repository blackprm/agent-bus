import { describe, it, expect, beforeEach } from "vitest";
import { AgentRegistry } from "../../src/core/registry.js";

describe("AgentRegistry", () => {
  let registry: AgentRegistry;

  beforeEach(() => {
    registry = new AgentRegistry();
  });

  it("registers an agent and returns agentId", () => {
    const result = registry.register({
      name: "claude-leader",
      role: "leader",
      type: "ai-cli",
      transport: "streamable-http",
      capabilities: ["code-gen", "review"],
    });
    expect(result.agentId).toBe("claude-leader-0");
    const agent = registry.get(result.agentId);
    expect(agent?.status).toBe("idle");
    expect(agent?.role).toBe("leader");
  });

  it("unregisters an agent", () => {
    const { agentId } = registry.register({
      name: "codex",
      role: "worker",
      type: "ai-cli",
      transport: "stdio",
      capabilities: ["code-gen"],
    });
    registry.unregister(agentId);
    expect(registry.get(agentId)).toBeUndefined();
  });

  it("discovers agents by capability", () => {
    registry.register({ name: "a", role: "worker", type: "ai-cli", transport: "stdio", capabilities: ["code-gen"] });
    registry.register({ name: "b", role: "worker", type: "ai-cli", transport: "stdio", capabilities: ["review"] });
    registry.register({ name: "c", role: "worker", type: "ai-cli", transport: "stdio", capabilities: ["code-gen", "review"] });

    const codeGenAgents = registry.discover("code-gen");
    expect(codeGenAgents).toHaveLength(2);
  });

  it("refreshes heartbeat on touch", () => {
    const { agentId } = registry.register({
      name: "x",
      role: "worker",
      type: "script",
      transport: "stdio",
      capabilities: [],
    });
    const before = registry.get(agentId)!.lastHeartbeat;
    registry.touch(agentId);
    const after = registry.get(agentId)!.lastHeartbeat;
    expect(after).toBeGreaterThanOrEqual(before);
  });

  it("marks stale agents as offline", () => {
    const { agentId } = registry.register({
      name: "stale",
      role: "worker",
      type: "script",
      transport: "stdio",
      capabilities: [],
    });
    // Force stale heartbeat
    const agent = registry.get(agentId)!;
    agent.lastHeartbeat = Date.now() - 120_000;
    registry.sweepOffline(60_000);
    expect(registry.get(agentId)!.status).toBe("offline");
  });

  it("updates agent status", () => {
    const { agentId } = registry.register({
      name: "w",
      role: "worker",
      type: "ai-cli",
      transport: "stdio",
      capabilities: [],
    });
    registry.setStatus(agentId, "busy");
    expect(registry.get(agentId)!.status).toBe("busy");
  });

  it("lists all agents", () => {
    registry.register({ name: "a", role: "leader", type: "ai-cli", transport: "streamable-http", capabilities: [] });
    registry.register({ name: "b", role: "worker", type: "script", transport: "stdio", capabilities: [] });
    expect(registry.listAll()).toHaveLength(2);
  });
});
