import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { BusEngine } from "../core/engine.js";
import { withPiggybacking } from "./helpers.js";

export function registerAddressTools(server: McpServer, engine: BusEngine): void {
  server.tool(
    "bus_register",
    "Register to AgentBus (call this FIRST). Returns your agentId.",
    {
      name: z.string().describe("Your name, e.g. 'claude-leader'"),
      role: z.enum(["leader", "worker"]).describe("leader=planner, worker=executor"),
      capabilities: z.array(z.string()).describe("What you can do, e.g. ['code-gen', 'review']"),
    },
    async ({ name, role, capabilities }) => {
      const result = engine.register({
        name,
        role,
        type: "ai-cli",
        transport: "streamable-http",
        capabilities,
      });
      return { content: [{ type: "text", text: JSON.stringify(result) }] };
    }
  );

  server.tool(
    "bus_discover",
    "List all agents (or filter by capability).",
    {
      capability: z.string().optional().describe("Optional: filter by capability"),
    },
    async ({ capability }) => {
      const agents = engine.discover(capability);
      return { content: [{ type: "text", text: JSON.stringify(agents) }] };
    }
  );

  server.tool(
    "bus_heartbeat",
    "Keep-alive ping. Also returns pending tasks in _bus field.",
    {
      agentId: z.string().describe("Your agentId"),
    },
    async ({ agentId }) => {
      const result = engine.heartbeat(agentId);
      const responseWithPiggybacking = withPiggybacking(result, agentId, engine);
      return { content: [{ type: "text", text: JSON.stringify(responseWithPiggybacking) }] };
    }
  );
}
