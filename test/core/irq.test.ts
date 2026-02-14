import { describe, it, expect, beforeEach } from "vitest";
import { IRQController } from "../../src/core/irq.js";

describe("IRQController", () => {
  let irq: IRQController;

  beforeEach(() => {
    irq = new IRQController();
  });

  it("sends an interrupt and returns irqId", () => {
    const { irqId } = irq.send({
      signal: "INT",
      from: "claude-0",
      target: "codex-0",
      reason: "task cancelled",
    });
    expect(irqId).toMatch(/^irq-/);
  });

  it("polls pending interrupts for a target", () => {
    irq.send({ signal: "INT", from: "claude-0", target: "codex-0", reason: "cancel" });
    irq.send({ signal: "SUSPEND", from: "claude-0", target: "codex-0", reason: "pause" });
    irq.send({ signal: "INT", from: "claude-0", target: "gemini-0", reason: "cancel" });

    const pending = irq.poll("codex-0");
    expect(pending).toHaveLength(2);
    // Consumed after poll
    expect(irq.poll("codex-0")).toHaveLength(0);
  });

  it("peeks without consuming", () => {
    irq.send({ signal: "TRAP", from: "codex-0", target: "claude-0", reason: "build failed" });
    expect(irq.peek("claude-0")).toHaveLength(1);
    expect(irq.peek("claude-0")).toHaveLength(1);
  });

  it("stores context with SUSPEND signal", () => {
    const { irqId } = irq.send({
      signal: "SUSPEND",
      from: "claude-0",
      target: "codex-0",
      reason: "preempted",
      context: { taskState: "partial" },
    });
    const interrupts = irq.poll("codex-0");
    expect(interrupts[0].context).toEqual({ taskState: "partial" });
  });

  it("links interrupt to a message via relatedMsgId", () => {
    irq.send({
      signal: "INT",
      from: "claude-0",
      target: "codex-0",
      reason: "cancel",
      relatedMsgId: "msg-001",
    });
    const pending = irq.poll("codex-0");
    expect(pending[0].relatedMsgId).toBe("msg-001");
  });
});
