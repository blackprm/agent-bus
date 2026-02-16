import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import express, { Request, Response } from "express";
import { randomUUID } from "node:crypto";
import { BusEngine } from "../core/engine.js";
import { registerAllTools } from "../tools/register-tools.js";
import { logger } from "../utils/logger.js";
import { BusEvent } from "../core/types.js";

export function createBusServer(engine: BusEngine) {
  const mcpServer = new McpServer({
    name: "agent-bus",
    version: "0.1.0",
  });

  registerAllTools(mcpServer, engine);

  return { mcpServer };
}

/**
 * SSE Subscription Manager
 * Manages SSE connections for real-time event push
 */
class SSESubscriptionManager {
  private subscribers = new Map<string, Set<Response>>();

  subscribe(agentId: string, res: Response): void {
    if (!this.subscribers.has(agentId)) {
      this.subscribers.set(agentId, new Set());
    }
    this.subscribers.get(agentId)!.add(res);
    logger.info(`SSE: Agent ${agentId} subscribed, total subscribers: ${this.subscribers.get(agentId)!.size}`);
  }

  unsubscribe(agentId: string, res: Response): void {
    const subs = this.subscribers.get(agentId);
    if (subs) {
      subs.delete(res);
      logger.info(`SSE: Agent ${agentId} unsubscribed, remaining: ${subs.size}`);
      if (subs.size === 0) {
        this.subscribers.delete(agentId);
      }
    }
  }

  push(agentId: string, event: BusEvent): void {
    const subs = this.subscribers.get(agentId);
    if (!subs || subs.size === 0) return;

    const data = JSON.stringify(event);
    const message = `data: ${data}\n\n`;

    for (const res of subs) {
      try {
        res.write(message);
      } catch (error) {
        logger.error(`SSE: Failed to push to ${agentId}:`, error);
        this.unsubscribe(agentId, res);
      }
    }
  }

  broadcast(event: BusEvent): void {
    for (const agentId of this.subscribers.keys()) {
      this.push(agentId, event);
    }
  }

  getSubscriberCount(): number {
    let total = 0;
    for (const subs of this.subscribers.values()) {
      total += subs.size;
    }
    return total;
  }
}

export async function startHttpServer(engine: BusEngine, port: number): Promise<void> {
  const app = express();
  const sseManager = new SSESubscriptionManager();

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

  // Subscribe to BusEngine events and push to SSE subscribers
  engine.on("message_queued", (event: BusEvent) => {
    // Push to the target agent
    if (event.data.to && typeof event.data.to === 'string') {
      sseManager.push(event.data.to, event);
    }
  });

  engine.on("interrupt_sent", (event: BusEvent) => {
    // Push to the target agent
    if (event.data.target && typeof event.data.target === 'string') {
      sseManager.push(event.data.target, event);
    }
  });

  engine.on("message_progress", (event: BusEvent) => {
    // Push progress updates to the sender (Leader)
    if (event.data.from && typeof event.data.from === 'string') {
      sseManager.push(event.data.from, event);
    }
  });

  engine.on("message_completed", (event: BusEvent) => {
    // Push to the sender (Leader who sent the task)
    if (event.data.from && typeof event.data.from === 'string') {
      sseManager.push(event.data.from, event);
    }
    // Also push to the receiver (Worker who completed the task)
    if (event.data.to && typeof event.data.to === 'string') {
      sseManager.push(event.data.to, event);
    }
  });

  engine.on("agent_registered", (event: BusEvent) => {
    sseManager.broadcast(event);
  });

  engine.on("agent_unregistered", (event: BusEvent) => {
    sseManager.broadcast(event);
  });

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

  // SSE Event Stream Endpoint
  app.get("/events/:agentId", (req: Request, res: Response) => {
    const agentId = Array.isArray(req.params.agentId) ? req.params.agentId[0] : req.params.agentId;

    if (!agentId) {
      res.status(400).json({ error: "agentId is required" });
      return;
    }

    // Verify agent exists
    const agent = engine.getAgent(agentId);
    if (!agent) {
      res.status(404).json({ error: `Agent ${agentId} not found` });
      return;
    }

    // Setup SSE headers
    res.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      "Connection": "keep-alive",
      "Access-Control-Allow-Origin": "*",
    });

    // Send initial connection message
    res.write(`data: ${JSON.stringify({
      type: "connected",
      timestamp: Date.now(),
      data: { agentId }
    })}\n\n`);

    // Send pending tasks immediately
    const pending = engine.peekPending(agentId);
    if (pending.pending_tasks > 0 || pending.pending_interrupts > 0) {
      res.write(`data: ${JSON.stringify({
        type: "pending_summary",
        timestamp: Date.now(),
        data: pending
      })}\n\n`);
    }

    // Subscribe to future events
    sseManager.subscribe(agentId, res);

    // Keep-alive ping every 30 seconds
    const keepAlive = setInterval(() => {
      res.write(`: keepalive\n\n`);
    }, 30000);

    // Cleanup on connection close
    req.on("close", () => {
      clearInterval(keepAlive);
      sseManager.unsubscribe(agentId, res);
      res.end();
    });
  });

  app.get("/health", (_req, res) => {
    res.json({
      status: "ok",
      agents: engine.registry.listAll().length,
      messages: engine.queue.listAll().length,
      sse_subscribers: sseManager.getSubscriberCount(),
    });
  });

  app.listen(port, () => {
    logger.info(`AgentBus HTTP server listening on port ${port}`);
    logger.info(`SSE event stream available at http://localhost:${port}/events/:agentId`);
  });
}
