import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { BusEngine } from "../core/engine.js";
import { withPiggybacking } from "./helpers.js";

export function registerDataTools(server: McpServer, engine: BusEngine): void {
  server.tool(
    "bus_send",
    "Send a task to another agent. Returns msgId to track it.",
    {
      from: z.string().describe("Your agentId"),
      to: z.string().describe("Target agentId"),
      action: z.string().describe("What to do, e.g. 'implement-api'"),
      body: z.string().describe("Task details"),
      priority: z.number().min(0).max(9).optional().describe("0-9, default=5"),
    },
    async ({ from, to, action, body, priority }) => {
      const result = engine.send({ from, to, action, body, priority });
      const responseWithPiggybacking = withPiggybacking(result, from, engine);
      return { content: [{ type: "text", text: JSON.stringify(responseWithPiggybacking) }] };
    }
  );

  server.tool(
    "bus_poll",
    "Check for new tasks assigned to you. Returns {messages, interrupts}.",
    {
      agentId: z.string().describe("Your agentId"),
    },
    async ({ agentId }) => {
      const result = engine.poll(agentId);
      // Note: poll already returns messages, no need for piggybacking
      return { content: [{ type: "text", text: JSON.stringify(result) }] };
    }
  );

  server.tool(
    "bus_report",
    "Report task completion. Notifies the sender via SSE.",
    {
      msgId: z.string().describe("Task msgId (from bus_poll)"),
      result: z.string().describe("What you did"),
      exitCode: z.number().describe("0=success, other=failure"),
      changedFiles: z.array(z.string()).optional().describe("Files you modified"),
    },
    async ({ msgId, result, exitCode, changedFiles }) => {
      const msg = engine.getMessage(msgId);
      const agentId = msg ? msg.to : null; // Reporter is the 'to' agent of the original message

      const ack = engine.report({ msgId, result, exitCode, changedFiles });
      const responseWithPiggybacking = withPiggybacking(ack, agentId, engine);
      return { content: [{ type: "text", text: JSON.stringify(responseWithPiggybacking) }] };
    }
  );

  server.tool(
    "bus_progress",
    "Report progress (optional). Notifies sender via SSE.",
    {
      msgId: z.string().describe("Task msgId"),
      percent: z.number().min(0).max(100).describe("0-100%"),
      log: z.string().describe("What you're doing now"),
    },
    async ({ msgId, percent, log }) => {
      const msg = engine.getMessage(msgId);
      const agentId = msg ? msg.to : null;

      const ack = engine.progress(msgId, percent, log);
      const responseWithPiggybacking = withPiggybacking(ack, agentId, engine);
      return { content: [{ type: "text", text: JSON.stringify(responseWithPiggybacking) }] };
    }
  );

  server.tool(
    "bus_get_message",
    "Query task status and results by msgId.",
    {
      msgId: z.string().describe("Task msgId to query"),
    },
    async ({ msgId }) => {
      const message = engine.getMessage(msgId);
      if (!message) {
        return { content: [{ type: "text", text: JSON.stringify({ error: "Message not found" }) }] };
      }
      return { content: [{ type: "text", text: JSON.stringify(message) }] };
    }
  );
}
