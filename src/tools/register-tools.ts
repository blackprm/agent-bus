import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { BusEngine } from "../core/engine.js";
import { registerAddressTools } from "./address-tools.js";
import { registerDataTools } from "./data-tools.js";
import { registerControlTools } from "./control-tools.js";

export function registerAllTools(server: McpServer, engine: BusEngine): void {
  registerAddressTools(server, engine);
  registerDataTools(server, engine);
  registerControlTools(server, engine);
}
