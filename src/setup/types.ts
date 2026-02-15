import type { AgentTransport } from "../core/types.js";

export interface SetupOptions {
  port?: number;
  forceStdio?: boolean;
}

export interface ProviderConfig {
  name: string;
  displayName: string;
  transport: AgentTransport;
  configPath: string;
  description: string;
}

export interface McpServerConfig {
  mcpServers?: {
    [key: string]: {
      type?: string;
      url?: string;
      command?: string;
      args?: string[];
    };
  };
  [key: string]: any;
}
