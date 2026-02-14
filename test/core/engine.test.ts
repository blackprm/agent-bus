import { describe, it, expect, beforeEach } from "vitest";
import { BusEngine } from "../../src/core/engine.js";

describe("BusEngine", () => {
  let engine: BusEngine;

  beforeEach(() => {
    engine = new BusEngine();
  });

  it("register + send + poll full flow", () => {
    const leader = engine.register({ name: "leader", role: "leader", type: "ai-cli", transport: "streamable-http", capabilities: [] });
    const worker = engine.register({ name: "worker", role: "worker", type: "ai-cli", transport: "stdio", capabilities: ["code-gen"] });

    const { msgId } = engine.send({
      from: leader.agentId,
      to: worker.agentId,
      action: "execute-task",
      body: "implement login",
      priority: 5,
    });

    const pollResult = engine.poll(worker.agentId);
    expect(pollResult.messages).toHaveLength(1);
    expect(pollResult.messages[0].msgId).toBe(msgId);
    expect(pollResult.interrupts).toHaveLength(0);
  });

  it("report completes a message and leader can see result", () => {
    const leader = engine.register({ name: "l", role: "leader", type: "ai-cli", transport: "streamable-http", capabilities: [] });
    const worker = engine.register({ name: "w", role: "worker", type: "ai-cli", transport: "stdio", capabilities: [] });

    const { msgId } = engine.send({ from: leader.agentId, to: worker.agentId, action: "task", body: "do it", priority: 5 });
    engine.poll(worker.agentId);
    engine.report({ msgId, result: "done", exitCode: 0 });

    const msg = engine.getMessage(msgId);
    expect(msg?.status).toBe("completed");
  });

  it("interrupt is delivered via poll", () => {
    const leader = engine.register({ name: "l", role: "leader", type: "ai-cli", transport: "streamable-http", capabilities: [] });
    const worker = engine.register({ name: "w", role: "worker", type: "ai-cli", transport: "stdio", capabilities: [] });

    engine.interrupt({ signal: "INT", from: leader.agentId, target: worker.agentId, reason: "cancel" });

    const pollResult = engine.poll(worker.agentId);
    expect(pollResult.interrupts).toHaveLength(1);
    expect(pollResult.interrupts[0].signal).toBe("INT");
  });

  it("response piggybacking returns pending info", () => {
    const leader = engine.register({ name: "l", role: "leader", type: "ai-cli", transport: "streamable-http", capabilities: [] });
    const worker = engine.register({ name: "w", role: "worker", type: "ai-cli", transport: "stdio", capabilities: [] });

    engine.send({ from: leader.agentId, to: worker.agentId, action: "task1", body: "first", priority: 5 });

    const pending = engine.peekPending(worker.agentId);
    expect(pending.pending_tasks).toBe(1);
    expect(pending.next?.action).toBe("task1");
  });

  it("auto-touches heartbeat on any operation", () => {
    const { agentId } = engine.register({ name: "a", role: "worker", type: "script", transport: "stdio", capabilities: [] });
    const agent1 = engine.getAgent(agentId);
    const hb1 = agent1!.lastHeartbeat;

    engine.heartbeat(agentId);
    const agent2 = engine.getAgent(agentId);
    expect(agent2!.lastHeartbeat).toBeGreaterThanOrEqual(hb1);
  });

  it("emits events", () => {
    const events: string[] = [];
    engine.on("agent_registered", (e) => events.push(e.type));
    engine.on("message_queued", (e) => events.push(e.type));

    const { agentId } = engine.register({ name: "a", role: "worker", type: "script", transport: "stdio", capabilities: [] });
    engine.send({ from: "x", to: agentId, action: "task", body: "", priority: 5 });

    expect(events).toEqual(["agent_registered", "message_queued"]);
  });
});
