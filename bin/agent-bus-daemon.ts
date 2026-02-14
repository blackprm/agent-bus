#!/usr/bin/env node
import { Command } from "commander";
import { BusEngine } from "../src/core/engine.js";
import { startHttpServer } from "../src/transport/http-server.js";
import { getDefaultConfig } from "../src/utils/config.js";
import { logger } from "../src/utils/logger.js";

const program = new Command();

program
  .name("agent-bus")
  .description("AgentBus — Heterogeneous multi-agent collaboration via MCP bus")
  .version("0.1.0");

program
  .command("start")
  .description("Start the AgentBus daemon")
  .option("-p, --port <port>", "HTTP port", "9800")
  .action(async (opts) => {
    const config = getDefaultConfig();
    const port = parseInt(opts.port, 10) || config.httpPort;
    const engine = new BusEngine();

    // Start heartbeat sweep timer
    setInterval(() => {
      const offlined = engine.registry.sweepOffline(config.heartbeatTimeoutMs);
      for (const id of offlined) {
        logger.warn(`Agent ${id} went offline (heartbeat timeout)`);
      }
      engine.queue.sweepExpired();
    }, config.heartbeatIntervalMs);

    logger.info("Starting AgentBus daemon...");
    await startHttpServer(engine, port);
  });

program
  .command("status")
  .description("Show bus status")
  .action(() => {
    logger.info("Status command — not yet implemented");
  });

program
  .command("agents")
  .description("List registered agents")
  .action(() => {
    logger.info("Agents command — not yet implemented");
  });

program
  .command("stop")
  .description("Stop the daemon")
  .action(() => {
    logger.info("Stop command — not yet implemented");
  });

program
  .command("dashboard")
  .description("Open TUI dashboard")
  .option("-p, --port <port>", "Connect to daemon on this port", "9800")
  .action(async () => {
    const engine = new BusEngine();
    const { startTUI } = await import("../src/tui/app.js");
    startTUI(engine);
  });

program
  .command("setup <provider>")
  .description("Auto-configure an AI CLI to connect to AgentBus")
  .option("-p, --port <port>", "AgentBus HTTP port", "9800")
  .action(async (provider: string, opts: { port: string }) => {
    const port = opts.port;
    const mcpConfig = {
      "agent-bus": {
        type: "streamable-http",
        url: `http://localhost:${port}/mcp`,
      },
    };
    logger.info(`Setup for ${provider} — configure MCP server at http://localhost:${port}/mcp`);
    logger.info(`Add to your MCP config:\n${JSON.stringify(mcpConfig, null, 2)}`);
  });

program.parse();
