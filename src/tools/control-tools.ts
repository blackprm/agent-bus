import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { BusEngine } from "../core/engine.js";

export function registerControlTools(server: McpServer, engine: BusEngine): void {
  server.tool(
    "bus_interrupt",
    "Send an interrupt signal to another agent. INT=cancel, SUSPEND=pause, RESUME=unpause, PREEMPT=priority override, TRAP=error report to leader.",
    {
      from: z.string().describe("Your agentId"),
      target: z.string().describe("Target agentId to interrupt"),
      signal: z.enum(["INT", "SUSPEND", "RESUME", "PREEMPT", "TRAP"]).describe("Interrupt signal type"),
      reason: z.string().describe("Why this interrupt is being sent"),
      relatedMsgId: z.string().optional().describe("Related task msgId if applicable"),
    },
    async ({ from, target, signal, reason, relatedMsgId }) => {
      const result = engine.interrupt({ signal, from, target, reason, relatedMsgId });
      return { content: [{ type: "text", text: JSON.stringify(result) }] };
    }
  );
}
