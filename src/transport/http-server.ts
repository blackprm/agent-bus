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
  const app = express();

  // Enable CORS for all routes
  app.use((_req, res, next) => {
    res.header("Access-Control-Allow-Origin", "*");
    res.header("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS");
    res.header("Access-Control-Allow-Headers", "Content-Type, Accept, mcp-session-id, Authorization");
    res.header("Access-Control-Expose-Headers", "mcp-session-id");
    next();
  });

  // Handle OPTIONS preflight requests
  app.use((_req, res, next) => {
    if (_req.method === "OPTIONS") {
      res.sendStatus(200);
    } else {
      next();
    }
  });

  // Map to store both server and transport by session ID
  const sessions = new Map<string, {
    mcpServer: McpServer;
    transport: StreamableHTTPServerTransport;
  }>();

  app.post("/mcp", async (req, res) => {
    const sessionId = req.headers["mcp-session-id"] as string | undefined;
    let session: { mcpServer: McpServer; transport: StreamableHTTPServerTransport };

    if (sessionId && sessions.has(sessionId)) {
      session = sessions.get(sessionId)!;
    } else {
      // Create new MCP server instance for this session
      const { mcpServer } = createBusServer(engine);
      const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: () => randomUUID() });
      await mcpServer.connect(transport);

      session = { mcpServer, transport };

      // Handle the request first - this will generate the session ID
      await session.transport.handleRequest(req, res);

      // Now store the session with the generated ID
      if (transport.sessionId) {
        sessions.set(transport.sessionId, session);
        logger.info(`New MCP session created: ${transport.sessionId}`);
      } else {
        logger.error("Failed to generate session ID");
      }

      return; // Already handled the request
    }

    await session.transport.handleRequest(req, res);
  });

  app.get("/mcp", async (req, res) => {
    const sessionId = req.headers["mcp-session-id"] as string;
    const session = sessions.get(sessionId);
    if (!session) {
      res.status(404).json({ error: "Session not found" });
      return;
    }
    await session.transport.handleRequest(req, res);
  });

  app.delete("/mcp", async (req, res) => {
    const sessionId = req.headers["mcp-session-id"] as string;
    const session = sessions.get(sessionId);
    if (session) {
      await session.transport.handleRequest(req, res);
      sessions.delete(sessionId);
      logger.info(`MCP session closed: ${sessionId}`);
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
