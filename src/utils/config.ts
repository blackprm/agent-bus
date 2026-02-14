export interface BusConfig {
  httpPort: number;
  udsPath: string;
  heartbeatIntervalMs: number;
  heartbeatTimeoutMs: number;
  defaultTtlMs: number;
}

export function getDefaultConfig(): BusConfig {
  return {
    httpPort: parseInt(process.env.AGENT_BUS_PORT ?? "9800", 10),
    udsPath: process.env.AGENT_BUS_SOCK ?? "/tmp/agent-bus.sock",
    heartbeatIntervalMs: 30_000,
    heartbeatTimeoutMs: 60_000,
    defaultTtlMs: 300_000,
  };
}
