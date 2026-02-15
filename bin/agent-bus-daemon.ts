#!/usr/bin/env node
import { Command } from "commander";
import { BusEngine } from "../src/core/engine.js";
import { startHttpServer } from "../src/transport/http-server.js";
import { getDefaultConfig } from "../src/utils/config.js";
import { logger } from "../src/utils/logger.js";
import { runInteractiveSetup } from "../src/setup/interactive-setup.js";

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
  .command("setup")
  .description("Interactive setup wizard — guide you through MCP server configuration")
  .option("-p, --port <port>", "AgentBus HTTP port", "9800")
  .option("--stdio", "Force stdio transport mode")
  .option("--http", "Force HTTP transport mode")
  .action(async (opts: { port: string; stdio?: boolean; http?: boolean }) => {
    try {
      await runInteractiveSetup({
        port: parseInt(opts.port, 10),
        forceStdio: opts.stdio ? true : opts.http ? false : undefined,
      });
    } catch (error) {
      logger.error("Setup failed:", error);
      process.exit(1);
    }
  });

program.parse();
