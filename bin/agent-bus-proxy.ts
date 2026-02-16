#!/usr/bin/env node
/**
 * stdio-to-HTTP MCP bridge
 * Forwards all MCP protocol messages from stdin/stdout to the HTTP daemon
 */

import * as readline from "node:readline";

const DAEMON_URL = process.env.AGENT_BUS_URL || "http://localhost:9800/mcp";

let sessionId: string | null = null;

// Read JSON-RPC messages from stdin
const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout,
  terminal: false,
});

rl.on("line", async (line) => {
  try {
    const request = JSON.parse(line);

    // Forward to HTTP daemon
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      "Accept": "application/json, text/event-stream",
    };

    if (sessionId) {
      headers["mcp-session-id"] = sessionId;
    }

    const response = await fetch(DAEMON_URL, {
      method: "POST",
      headers,
      body: JSON.stringify(request),
    });

    // Store session ID from response
    const newSessionId = response.headers.get("mcp-session-id");
    if (newSessionId) {
      sessionId = newSessionId;
    }

    // Parse SSE response
    const text = await response.text();
    const lines = text.split("\n");

    for (const line of lines) {
      if (line.startsWith("data: ")) {
        const data = line.substring(6);
        console.log(data);
      }
    }
  } catch (error) {
    console.error(
      JSON.stringify({
        jsonrpc: "2.0",
        error: {
          code: -32603,
          message: `Proxy error: ${(error as Error).message}`,
        },
        id: null,
      })
    );
  }
});

rl.on("close", () => {
  process.exit(0);
});
