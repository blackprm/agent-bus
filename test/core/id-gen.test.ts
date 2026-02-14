import { describe, it, expect } from "vitest";
import { generateMsgId, generateAgentId, generateIrqId } from "../../src/utils/id-gen.js";

describe("ID Generator", () => {
  it("generates unique message IDs with prefix", () => {
    const id1 = generateMsgId();
    const id2 = generateMsgId();
    expect(id1).toMatch(/^msg-\d{8}-\d{6}-\d{3}-\d{4}$/);
    expect(id1).not.toBe(id2);
  });

  it("generates agent IDs with name prefix and counter", () => {
    const id1 = generateAgentId("claude");
    const id2 = generateAgentId("claude");
    const id3 = generateAgentId("codex");
    expect(id1).toBe("claude-0");
    expect(id2).toBe("claude-1");
    expect(id3).toBe("codex-0");
  });

  it("generates unique IRQ IDs", () => {
    const id = generateIrqId();
    expect(id).toMatch(/^irq-\d{8}-\d{6}-\d{3}-\d{4}$/);
  });
});
