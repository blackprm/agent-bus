import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { BusEngine } from "../core/engine.js";
import { withPiggybacking } from "./helpers.js";

export function registerControlTools(server: McpServer, engine: BusEngine): void {
  server.tool(
    "bus_interrupt",
    "Send interrupt signal (INT=cancel, SUSPEND=pause, RESUME=unpause, PREEMPT=urgent, TRAP=error).",
    {
      from: z.string().describe("Your agentId"),
      target: z.string().describe("Who to interrupt"),
      signal: z.enum(["INT", "SUSPEND", "RESUME", "PREEMPT", "TRAP"]).describe("Signal type"),
      reason: z.string().describe("Why"),
      relatedMsgId: z.string().optional().describe("Related task msgId"),
    },
    async ({ from, target, signal, reason, relatedMsgId }) => {
      const result = engine.interrupt({ signal, from, target, reason, relatedMsgId });
      const responseWithPiggybacking = withPiggybacking(result, from, engine);
      return { content: [{ type: "text", text: JSON.stringify(responseWithPiggybacking) }] };
    }
  );
}
