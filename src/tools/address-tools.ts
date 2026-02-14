import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { BusEngine } from "../core/engine.js";

export function registerAddressTools(server: McpServer, engine: BusEngine): void {
  server.tool(
    "bus_register",
    "Register this agent to the AgentBus. Call this first before using any other bus tools.",
    {
      name: z.string().describe("A short name for this agent, e.g. 'claude-leader' or 'codex-backend'"),
      role: z.enum(["leader", "worker"]).describe("'leader' plans and delegates; 'worker' executes tasks"),
      capabilities: z.array(z.string()).describe("List of capabilities, e.g. ['code-gen', 'review', 'test-run']"),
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
    "Discover agents on the bus, optionally filtered by capability.",
    {
      capability: z.string().optional().describe("Filter agents by this capability"),
    },
    async ({ capability }) => {
      const agents = engine.discover(capability);
      return { content: [{ type: "text", text: JSON.stringify(agents) }] };
    }
  );

  server.tool(
    "bus_heartbeat",
    "Send a heartbeat to keep this agent's registration alive.",
    {
      agentId: z.string().describe("Your agentId (from bus_register)"),
    },
    async ({ agentId }) => {
      const result = engine.heartbeat(agentId);
      return { content: [{ type: "text", text: JSON.stringify(result) }] };
    }
  );
}
