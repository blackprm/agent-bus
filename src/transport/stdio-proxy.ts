import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { BusEngine } from "../core/engine.js";
import { registerAllTools } from "../tools/register-tools.js";

export async function startStdioProxy(engine: BusEngine): Promise<void> {
  const server = new McpServer({
    name: "agent-bus-proxy",
    version: "0.1.0",
  });

  registerAllTools(server, engine);

  const transport = new StdioServerTransport();
  await server.connect(transport);
}
