import { describe, it, expect, beforeEach } from "vitest";
import { BusEngine } from "../../src/core/engine.js";

describe("Integration: Full Bus Flow", () => {
  let engine: BusEngine;

  beforeEach(() => {
    engine = new BusEngine();
  });

  it("leader delegates task to worker, worker reports back", () => {
    // 1. Both agents register
    const leader = engine.register({ name: "claude", role: "leader", type: "ai-cli", transport: "streamable-http", capabilities: ["planning"] });
    const worker = engine.register({ name: "codex", role: "worker", type: "ai-cli", transport: "stdio", capabilities: ["code-gen"] });

    // 2. Leader sends task
    const { msgId } = engine.send({
      from: leader.agentId,
      to: worker.agentId,
      action: "execute-task",
      body: "Implement user login API with bcrypt password hashing",
      priority: 5,
    });

    // 3. Worker polls and gets the task
    const poll1 = engine.poll(worker.agentId);
    expect(poll1.messages).toHaveLength(1);
    expect(poll1.messages[0].payload.body).toContain("bcrypt");

    // 4. Worker reports progress
    engine.progress(msgId, 50, "Implementing API endpoint");

    // 5. Worker completes task
    engine.report({
      msgId,
      result: "Login API implemented with bcrypt. Changed 3 files.",
      exitCode: 0,
      changedFiles: ["src/auth/login.ts", "src/auth/hash.ts", "test/auth.test.ts"],
    });

    // 6. Verify completion
    const msg = engine.getMessage(msgId);
    expect(msg?.status).toBe("completed");
  });

  it("leader interrupts worker mid-task", () => {
    const leader = engine.register({ name: "claude", role: "leader", type: "ai-cli", transport: "streamable-http", capabilities: [] });
    const worker = engine.register({ name: "codex", role: "worker", type: "ai-cli", transport: "stdio", capabilities: ["code-gen"] });

    // Send task
    const { msgId } = engine.send({ from: leader.agentId, to: worker.agentId, action: "execute-task", body: "big refactor", priority: 5 });
    engine.poll(worker.agentId); // worker picks up task

    // Leader sends interrupt
    engine.interrupt({ signal: "INT", from: leader.agentId, target: worker.agentId, reason: "Requirements changed", relatedMsgId: msgId });

    // Worker polls again and sees interrupt
    const poll2 = engine.poll(worker.agentId);
    expect(poll2.interrupts).toHaveLength(1);
    expect(poll2.interrupts[0].signal).toBe("INT");

    // Worker reports interrupted
    engine.report({ msgId, result: "Interrupted: partial refactor", exitCode: 130 });
    expect(engine.getMessage(msgId)?.status).toBe("completed");
  });

  it("worker TRAP notifies leader of error", () => {
    const leader = engine.register({ name: "claude", role: "leader", type: "ai-cli", transport: "streamable-http", capabilities: [] });
    const worker = engine.register({ name: "codex", role: "worker", type: "ai-cli", transport: "stdio", capabilities: ["code-gen"] });

    // Worker encounters error and sends TRAP
    engine.interrupt({ signal: "TRAP", from: worker.agentId, target: leader.agentId, reason: "Build failed: missing dependency 'bcrypt'" });

    // Leader polls and sees the TRAP
    const poll = engine.poll(leader.agentId);
    expect(poll.interrupts).toHaveLength(1);
    expect(poll.interrupts[0].signal).toBe("TRAP");
    expect(poll.interrupts[0].reason).toContain("bcrypt");
  });

  it("response piggybacking delivers pending info without explicit poll", () => {
    const leader = engine.register({ name: "claude", role: "leader", type: "ai-cli", transport: "streamable-http", capabilities: [] });
    const worker = engine.register({ name: "codex", role: "worker", type: "ai-cli", transport: "stdio", capabilities: ["code-gen"] });

    // Leader queues two tasks
    engine.send({ from: leader.agentId, to: worker.agentId, action: "task-1", body: "first task", priority: 5 });
    engine.send({ from: leader.agentId, to: worker.agentId, action: "task-2", body: "second task", priority: 3 });

    // Worker peeks (simulates piggybacking on any tool response)
    const pending = engine.peekPending(worker.agentId);
    expect(pending.pending_tasks).toBe(2);
    expect(pending.next?.action).toBe("task-1"); // highest priority first
  });

  it("multi-worker parallel execution", () => {
    const leader = engine.register({ name: "claude", role: "leader", type: "ai-cli", transport: "streamable-http", capabilities: [] });
    const backend = engine.register({ name: "codex", role: "worker", type: "ai-cli", transport: "stdio", capabilities: ["backend"] });
    const frontend = engine.register({ name: "gemini", role: "worker", type: "ai-cli", transport: "streamable-http", capabilities: ["frontend"] });

    // Leader sends tasks to both workers
    const { msgId: m1 } = engine.send({ from: leader.agentId, to: backend.agentId, action: "execute-task", body: "backend API", priority: 5 });
    const { msgId: m2 } = engine.send({ from: leader.agentId, to: frontend.agentId, action: "execute-task", body: "frontend UI", priority: 5 });

    // Both workers poll independently
    const backendPoll = engine.poll(backend.agentId);
    const frontendPoll = engine.poll(frontend.agentId);
    expect(backendPoll.messages).toHaveLength(1);
    expect(frontendPoll.messages).toHaveLength(1);

    // Both report back
    engine.report({ msgId: m1, result: "API done", exitCode: 0 });
    engine.report({ msgId: m2, result: "UI done", exitCode: 0 });

    expect(engine.getMessage(m1)?.status).toBe("completed");
    expect(engine.getMessage(m2)?.status).toBe("completed");
  });
});
