import { describe, it, expect, beforeEach } from "vitest";
import { MessageQueue } from "../../src/core/queue.js";

describe("MessageQueue", () => {
  let queue: MessageQueue;

  beforeEach(() => {
    queue = new MessageQueue();
  });

  it("enqueues a message and returns msgId", () => {
    const { msgId } = queue.enqueue({
      from: "claude-0",
      to: "codex-0",
      type: "task",
      priority: 5,
      payload: { action: "execute-task", body: "implement login", format: "text" },
    });
    expect(msgId).toMatch(/^msg-/);
  });

  it("polls messages for a target agent, ordered by priority desc", () => {
    queue.enqueue({ from: "claude-0", to: "codex-0", type: "task", priority: 3, payload: { action: "low", body: "", format: "text" } });
    queue.enqueue({ from: "claude-0", to: "codex-0", type: "task", priority: 9, payload: { action: "high", body: "", format: "text" } });
    queue.enqueue({ from: "claude-0", to: "gemini-0", type: "task", priority: 5, payload: { action: "other", body: "", format: "text" } });

    const messages = queue.poll("codex-0");
    expect(messages).toHaveLength(2);
    expect(messages[0].payload.action).toBe("high");
    expect(messages[1].payload.action).toBe("low");
  });

  it("marks polled messages as delivered", () => {
    queue.enqueue({ from: "claude-0", to: "codex-0", type: "task", priority: 5, payload: { action: "a", body: "", format: "text" } });
    queue.poll("codex-0");
    const again = queue.poll("codex-0");
    expect(again).toHaveLength(0);
  });

  it("completes a message with result", () => {
    const { msgId } = queue.enqueue({ from: "claude-0", to: "codex-0", type: "task", priority: 5, payload: { action: "a", body: "", format: "text" } });
    queue.poll("codex-0");
    queue.complete(msgId, { result: "done", exitCode: 0 });
    const msg = queue.getMessage(msgId);
    expect(msg?.status).toBe("completed");
  });

  it("cancels a message", () => {
    const { msgId } = queue.enqueue({ from: "claude-0", to: "codex-0", type: "task", priority: 5, payload: { action: "a", body: "", format: "text" } });
    queue.cancel(msgId);
    expect(queue.getMessage(msgId)?.status).toBe("cancelled");
  });

  it("expires messages past TTL", () => {
    const { msgId } = queue.enqueue({ from: "claude-0", to: "codex-0", type: "task", priority: 5, payload: { action: "a", body: "", format: "text" }, ttl: 1 });
    // Force time forward
    const msg = queue.getMessage(msgId)!;
    msg.createdAt = Date.now() - 1000;
    queue.sweepExpired();
    expect(queue.getMessage(msgId)?.status).toBe("expired");
  });

  it("peeks pending messages without consuming them", () => {
    queue.enqueue({ from: "claude-0", to: "codex-0", type: "task", priority: 5, payload: { action: "a", body: "", format: "text" } });
    const peek1 = queue.peek("codex-0");
    const peek2 = queue.peek("codex-0");
    expect(peek1).toHaveLength(1);
    expect(peek2).toHaveLength(1);
  });

  it("updates progress on a message", () => {
    const { msgId } = queue.enqueue({ from: "claude-0", to: "codex-0", type: "task", priority: 5, payload: { action: "a", body: "", format: "text" } });
    queue.poll("codex-0");
    queue.progress(msgId, 60, "running tests");
    const msg = queue.getMessage(msgId);
    expect((msg as any).progress).toBe(60);
  });

  it("lists all messages", () => {
    queue.enqueue({ from: "a", to: "b", type: "task", priority: 5, payload: { action: "x", body: "", format: "text" } });
    queue.enqueue({ from: "a", to: "c", type: "task", priority: 3, payload: { action: "y", body: "", format: "text" } });
    expect(queue.listAll()).toHaveLength(2);
  });
});
