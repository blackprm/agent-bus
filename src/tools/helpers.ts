/**
 * Shared helper functions for MCP tools
 */

import { BusEngine } from "../core/engine.js";

/**
 * Attach pending tasks info to tool responses (Response Piggybacking)
 * This allows agents to discover new tasks without explicit polling
 */
export function withPiggybacking(result: any, agentId: string | null, engine: BusEngine) {
  if (!agentId) return result;

  const pending = engine.peekPending(agentId);
  return {
    ...result,
    _bus: pending
  };
}
