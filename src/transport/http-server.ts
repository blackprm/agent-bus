import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import express from "express";
import { randomUUID } from "node:crypto";
import { BusEngine } from "../core/engine.js";
import { registerAllTools } from "../tools/register-tools.js";
import { logger } from "../utils/logger.js";

export function createBusServer(engine: BusEngine) {
  const mcpServer = new McpServer({
    name: "agent-bus",
    version: "0.1.0",
  });

  registerAllTools(mcpServer, engine);

  return { mcpServer };
}

export async function startHttpServer(engine: BusEngine, port: number): Promise<void> {
  const { mcpServer } = createBusServer(engine);
  const app = express();

  // Map to store transports by session ID
  const transports = new Map<string, StreamableHTTPServerTransport>();

  app.post("/mcp", async (req, res) => {
    const sessionId = req.headers["mcp-session-id"] as string | undefined;
    let transport: StreamableHTTPServerTransport;

    if (sessionId && transports.has(sessionId)) {
      transport = transports.get(sessionId)!;
    } else {
      transport = new StreamableHTTPServerTransport({ sessionIdGenerator: () => randomUUID() });
      await mcpServer.connect(transport);
      transports.set(transport.sessionId!, transport);
    }

    await transport.handleRequest(req, res);
  });

  app.get("/mcp", async (req, res) => {
    const sessionId = req.headers["mcp-session-id"] as string;
    const transport = transports.get(sessionId);
    if (!transport) {
      res.status(404).json({ error: "Session not found" });
      return;
    }
    await transport.handleRequest(req, res);
  });

  app.delete("/mcp", async (req, res) => {
    const sessionId = req.headers["mcp-session-id"] as string;
    const transport = transports.get(sessionId);
    if (transport) {
      await transport.handleRequest(req, res);
      transports.delete(sessionId);
    } else {
      res.status(404).json({ error: "Session not found" });
    }
  });

  app.get("/health", (_req, res) => {
    res.json({
      status: "ok",
      agents: engine.registry.listAll().length,
      messages: engine.queue.listAll().length,
    });
  });

  app.listen(port, () => {
    logger.info(`AgentBus HTTP server listening on port ${port}`);
  });
}
