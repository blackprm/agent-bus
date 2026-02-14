#!/usr/bin/env node
import { BusEngine } from "../src/core/engine.js";
import { startStdioProxy } from "../src/transport/stdio-proxy.js";

const engine = new BusEngine();
startStdioProxy(engine).catch((err) => {
  console.error("Failed to start agent-bus-proxy:", err);
  process.exit(1);
});
