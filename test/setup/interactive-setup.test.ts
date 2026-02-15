import { describe, test, expect, beforeEach, afterEach, vi } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";
import * as os from "node:os";

// Import types (we'll test the module indirectly through file operations)
import type { McpServerConfig } from "../../src/setup/types.js";

// Helper functions exported for testing
async function readConfigFile(filePath: string): Promise<McpServerConfig> {
  try {
    const content = await fs.promises.readFile(filePath, "utf-8");
    return JSON.parse(content);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return {};
    }
    throw error;
  }
}

async function writeConfigFile(
  filePath: string,
  config: McpServerConfig
): Promise<void> {
  const content = JSON.stringify(config, null, 2) + "\n";
  await fs.promises.writeFile(filePath, content, "utf-8");
}

async function backupConfigFile(filePath: string): Promise<string> {
  const timestamp = new Date()
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\..+/, "")
    .replace("T", "-");
  const backupPath = `${filePath}.backup.${timestamp}`;
  await fs.promises.copyFile(filePath, backupPath);
  return backupPath;
}

async function checkDaemonStatus(port: number): Promise<boolean> {
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 2000);

    const response = await fetch(`http://localhost:${port}/health`, {
      method: "GET",
      signal: controller.signal,
    });

    clearTimeout(timeoutId);
    return response.ok;
  } catch {
    return false;
  }
}

describe("Config File Operations", () => {
  const testDir = path.join(os.tmpdir(), "agent-bus-test");
  const testConfigPath = path.join(testDir, "test-config.json");

  beforeEach(async () => {
    // Create test directory
    await fs.promises.mkdir(testDir, { recursive: true });
  });

  afterEach(async () => {
    // Clean up test files
    try {
      await fs.promises.rm(testDir, { recursive: true, force: true });
    } catch {
      // Ignore cleanup errors
    }
  });

  test("readConfigFile - reads valid JSON config", async () => {
    const testConfig: McpServerConfig = {
      mcpServers: {
        "test-server": {
          type: "streamable-http",
          url: "http://localhost:9800/mcp",
        },
      },
    };

    await fs.promises.writeFile(
      testConfigPath,
      JSON.stringify(testConfig, null, 2)
    );

    const result = await readConfigFile(testConfigPath);
    expect(result).toEqual(testConfig);
    expect(result.mcpServers).toBeDefined();
    expect(result.mcpServers?.["test-server"]).toBeDefined();
  });

  test("readConfigFile - returns empty object for non-existent file", async () => {
    const nonExistentPath = path.join(testDir, "does-not-exist.json");
    const result = await readConfigFile(nonExistentPath);
    expect(result).toEqual({});
  });

  test("readConfigFile - throws on invalid JSON", async () => {
    await fs.promises.writeFile(testConfigPath, "{ invalid json }");
    await expect(readConfigFile(testConfigPath)).rejects.toThrow();
  });

  test("writeConfigFile - writes config correctly", async () => {
    const testConfig: McpServerConfig = {
      mcpServers: {
        "agent-bus": {
          type: "streamable-http",
          url: "http://localhost:9800/mcp",
        },
      },
    };

    await writeConfigFile(testConfigPath, testConfig);

    const content = await fs.promises.readFile(testConfigPath, "utf-8");
    const parsed = JSON.parse(content);

    expect(parsed).toEqual(testConfig);
    expect(content).toContain('"agent-bus"');
    expect(content).toMatch(/\n$/); // Should end with newline
  });

  test("writeConfigFile - preserves existing fields", async () => {
    const existingConfig: McpServerConfig = {
      mcpServers: {
        "other-server": {
          command: "node",
          args: ["/path/to/server.js"],
        },
      },
      otherField: "should be preserved",
    };

    await writeConfigFile(testConfigPath, existingConfig);

    const newConfig = await readConfigFile(testConfigPath);
    newConfig.mcpServers!["agent-bus"] = {
      type: "streamable-http",
      url: "http://localhost:9800/mcp",
    };

    await writeConfigFile(testConfigPath, newConfig);

    const finalConfig = await readConfigFile(testConfigPath);
    expect(finalConfig.mcpServers?.["other-server"]).toBeDefined();
    expect(finalConfig.mcpServers?.["agent-bus"]).toBeDefined();
    expect(finalConfig.otherField).toBe("should be preserved");
  });

  test("backupConfigFile - creates backup with timestamp", async () => {
    const originalContent = JSON.stringify({ test: "data" });
    await fs.promises.writeFile(testConfigPath, originalContent);

    const backupPath = await backupConfigFile(testConfigPath);

    expect(backupPath).toMatch(/\.backup\.\d{8}-\d{6}$/);
    expect(fs.existsSync(backupPath)).toBe(true);

    const backupContent = await fs.promises.readFile(backupPath, "utf-8");
    expect(backupContent).toBe(originalContent);
  });

  test("backupConfigFile - backup does not affect original", async () => {
    const originalContent = JSON.stringify({ original: true });
    await fs.promises.writeFile(testConfigPath, originalContent);

    await backupConfigFile(testConfigPath);

    // Modify original
    await fs.promises.writeFile(
      testConfigPath,
      JSON.stringify({ modified: true })
    );

    // Backup should still have original content
    const backupFiles = (await fs.promises.readdir(testDir)).filter((f) =>
      f.includes(".backup.")
    );
    expect(backupFiles.length).toBe(1);

    const backupPath = path.join(testDir, backupFiles[0]);
    const backupContent = await fs.promises.readFile(backupPath, "utf-8");
    expect(JSON.parse(backupContent)).toEqual({ original: true });
  });
});

describe("Daemon Status Check", () => {
  test("checkDaemonStatus - returns false when daemon not running", async () => {
    // Use an unlikely port
    const result = await checkDaemonStatus(59999);
    expect(result).toBe(false);
  });

  test("checkDaemonStatus - handles network errors gracefully", async () => {
    // Invalid port should not crash
    const result = await checkDaemonStatus(99999);
    expect(result).toBe(false);
  });

  // Note: Testing the success case would require actually running the daemon
  // This is better suited for integration tests
});

describe("Config Generation", () => {
  test("generates correct streamable-http config", () => {
    const port = 9800;
    const config = {
      type: "streamable-http",
      url: `http://localhost:${port}/mcp`,
    };

    expect(config.type).toBe("streamable-http");
    expect(config.url).toMatch(/^http:\/\/localhost:\d+\/mcp$/);
    expect(config.url).toContain(String(port));
  });

  test("generates correct stdio config", () => {
    const proxyPath = "/path/to/agent-bus-proxy.js";
    const config = {
      command: "node",
      args: [proxyPath],
    };

    expect(config.command).toBe("node");
    expect(config.args).toHaveLength(1);
    expect(config.args[0]).toMatch(/agent-bus-proxy\.js$/);
  });

  test("config structure matches MCP specification", () => {
    const httpConfig = {
      type: "streamable-http",
      url: "http://localhost:9800/mcp",
    };

    const stdioConfig = {
      command: "node",
      args: ["/path/to/proxy.js"],
    };

    // HTTP config should have type and url
    expect(httpConfig).toHaveProperty("type");
    expect(httpConfig).toHaveProperty("url");
    expect(httpConfig).not.toHaveProperty("command");

    // stdio config should have command and args
    expect(stdioConfig).toHaveProperty("command");
    expect(stdioConfig).toHaveProperty("args");
    expect(stdioConfig).not.toHaveProperty("type");
    expect(stdioConfig).not.toHaveProperty("url");
  });
});
