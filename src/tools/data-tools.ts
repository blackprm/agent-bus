import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { BusEngine } from "../core/engine.js";

export function registerDataTools(server: McpServer, engine: BusEngine): void {
  server.tool(
    "bus_send",
    "Send a task or message to another agent on the bus.",
    {
      from: z.string().describe("Your agentId (from bus_register)"),
      to: z.string().describe("Target agentId"),
      action: z.string().describe("Action type, e.g. 'execute-task', 'review-code'"),
      body: z.string().describe("Task description or message content"),
      priority: z.number().min(0).max(9).optional().describe("Priority 0-9, default 5, 9 is highest"),
    },
    async ({ from, to, action, body, priority }) => {
      const result = engine.send({ from, to, action, body, priority });
      return { content: [{ type: "text", text: JSON.stringify(result) }] };
    }
  );

  server.tool(
    "bus_poll",
    "Poll for pending tasks and interrupt signals. Call this to receive new work.",
    {
      agentId: z.string().describe("Your agentId"),
    },
    async ({ agentId }) => {
      const result = engine.poll(agentId);
      return { content: [{ type: "text", text: JSON.stringify(result) }] };
    }
  );

  server.tool(
    "bus_report",
    "Report task completion with results.",
    {
      msgId: z.string().describe("The msgId of the task being completed"),
      result: z.string().describe("Result summary"),
      exitCode: z.number().describe("0 for success, non-zero for failure, 130 for interrupted"),
      changedFiles: z.array(z.string()).optional().describe("List of files modified"),
    },
    async ({ msgId, result, exitCode, changedFiles }) => {
      const ack = engine.report({ msgId, result, exitCode, changedFiles });
      return { content: [{ type: "text", text: JSON.stringify(ack) }] };
    }
  );

  server.tool(
    "bus_progress",
    "Report progress on an in-flight task.",
    {
      msgId: z.string().describe("The msgId of the task"),
      percent: z.number().min(0).max(100).describe("Completion percentage"),
      log: z.string().describe("Progress log message"),
    },
    async ({ msgId, percent, log }) => {
      const ack = engine.progress(msgId, percent, log);
      return { content: [{ type: "text", text: JSON.stringify(ack) }] };
    }
  );
}
