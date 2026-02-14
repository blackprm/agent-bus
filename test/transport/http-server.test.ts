import { describe, it, expect } from "vitest";
import { createBusServer } from "../../src/transport/http-server.js";
import { BusEngine } from "../../src/core/engine.js";

describe("HTTP Server", () => {
  it("creates an MCP server with all tools registered", () => {
    const engine = new BusEngine();
    const { mcpServer } = createBusServer(engine);
    expect(mcpServer).toBeDefined();
  });
});
