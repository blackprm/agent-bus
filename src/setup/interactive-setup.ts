import * as readline from "node:readline";
import * as fs from "node:fs";
import * as path from "node:path";
import * as os from "node:os";
import { getDefaultConfig } from "../utils/config.js";
import { logger } from "../utils/logger.js";
import type { SetupOptions, ProviderConfig, McpServerConfig } from "./types.js";

// Supported AI CLI providers
const PROVIDERS: ProviderConfig[] = [
  {
    name: "claude-code",
    displayName: "Claude Code",
    transport: "streamable-http",
    configPath: "~/.claude/settings.local.json",
    description: "Anthropic Claude CLI (推荐用于 Leader)",
  },
  {
    name: "codex-cli",
    displayName: "Codex CLI",
    transport: "stdio",
    configPath: "~/.codex/mcp.json",
    description: "OpenAI Codex CLI (适合 Worker)",
  },
  {
    name: "gemini",
    displayName: "Gemini CLI",
    transport: "streamable-http",
    configPath: "~/.gemini/config.json",
    description: "Google Gemini CLI",
  },
  {
    name: "cursor",
    displayName: "Cursor Editor",
    transport: "streamable-http",
    configPath: "~/.cursor/mcp.json",
    description: "Cursor AI Editor",
  },
  {
    name: "zed",
    displayName: "Zed Editor",
    transport: "stdio",
    configPath: "~/.config/zed/mcp.json",
    description: "Zed Editor",
  },
  {
    name: "custom",
    displayName: "自定义配置",
    transport: "streamable-http",
    configPath: "",
    description: "手动指定配置文件路径",
  },
];

/**
 * Check if AgentBus daemon is running
 */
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

/**
 * Read MCP config file
 */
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

/**
 * Write MCP config file
 */
async function writeConfigFile(
  filePath: string,
  config: McpServerConfig
): Promise<void> {
  const content = JSON.stringify(config, null, 2) + "\n";
  await fs.promises.writeFile(filePath, content, "utf-8");
}

/**
 * Backup existing config file
 */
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

/**
 * Interactive setup helper class
 */
class InteractiveSetup {
  private rl: readline.Interface;

  constructor() {
    this.rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout,
    });
  }

  /**
   * Ask a question and return the answer
   */
  ask(question: string): Promise<string> {
    return new Promise((resolve) => {
      this.rl.question(question, (answer) => {
        resolve(answer.trim());
      });
    });
  }

  /**
   * Display a list and let user select one option
   */
  async select(prompt: string, options: string[]): Promise<number> {
    console.log("");
    options.forEach((option, index) => {
      console.log(`  ${index + 1}. ${option}`);
    });
    console.log("");

    while (true) {
      const answer = await this.ask(`${prompt} (1-${options.length}): `);
      const choice = parseInt(answer, 10);

      if (choice >= 1 && choice <= options.length) {
        return choice - 1;
      }

      console.log(`❌ 请输入 1-${options.length} 之间的数字`);
    }
  }

  /**
   * Display a list and let user select multiple options
   */
  async multiSelect(prompt: string, options: string[]): Promise<number[]> {
    console.log("");
    options.forEach((option, index) => {
      console.log(`  ${index + 1}. ${option}`);
    });
    console.log("");

    while (true) {
      const answer = await this.ask(
        `${prompt} (输入序号，用逗号或空格分隔，如: 1,2,5 或 1 2 5): `
      );

      // Parse input - support comma or space separated
      const trimmed = answer.trim();
      if (trimmed === "") {
        console.log("❌ 请至少选择一个选项");
        continue;
      }

      const parts = trimmed.split(/[,\s]+/).map((s) => s.trim()).filter((s) => s);
      const choices: number[] = [];
      let valid = true;

      for (const part of parts) {
        const num = parseInt(part, 10);
        if (isNaN(num) || num < 1 || num > options.length) {
          console.log(`❌ 无效的序号: ${part}（请输入 1-${options.length} 之间的数字）`);
          valid = false;
          break;
        }
        // Convert to 0-based index and avoid duplicates
        const index = num - 1;
        if (!choices.includes(index)) {
          choices.push(index);
        }
      }

      if (valid && choices.length > 0) {
        // Sort choices
        choices.sort((a, b) => a - b);
        return choices;
      }
    }
  }

  /**
   * Ask a yes/no confirmation question
   */
  async confirm(question: string, defaultValue: boolean = true): Promise<boolean> {
    const hint = defaultValue ? "[Y/n]" : "[y/N]";
    const answer = await this.ask(`${question} ${hint}: `);

    if (answer === "") {
      return defaultValue;
    }

    const lower = answer.toLowerCase();
    return lower === "y" || lower === "yes" || lower === "是";
  }

  /**
   * Close the readline interface
   */
  close(): void {
    this.rl.close();
  }
}

/**
 * Main interactive setup flow
 */
export async function runInteractiveSetup(options: SetupOptions = {}): Promise<void> {
  const setup = new InteractiveSetup();

  try {
    // 1. Welcome message
    console.log("\n" + "=".repeat(60));
    console.log("🚀 AgentBus MCP 配置向导");
    console.log("=".repeat(60) + "\n");

    // 2. Check daemon status
    const port = options.port || getDefaultConfig().httpPort;
    const isDaemonRunning = await checkDaemonStatus(port);

    if (!isDaemonRunning) {
      console.log("⚠️  AgentBus daemon 未运行在端口", port);
      console.log("   提示: 配置完成后，请运行 'agent-bus start' 启动服务\n");
    } else {
      console.log(`✅ AgentBus daemon 运行中 (端口 ${port})\n`);
    }

    // 3. Select AI CLI tools (multi-select)
    console.log("请选择您要配置的 AI CLI 工具（可多选）:");
    const providerIndices = await setup.multiSelect(
      "请输入序号",
      PROVIDERS.map((p) => `${p.displayName} - ${p.description}`)
    );
    const selectedProviders = providerIndices.map((i) => PROVIDERS[i]);

    console.log(
      `\n✓ 已选择 ${selectedProviders.length} 个工具: ${selectedProviders.map((p) => p.displayName).join(", ")}\n`
    );

    // 4. Prepare configurations for all selected providers
    interface ProviderSetup {
      provider: ProviderConfig;
      configPath: string;
      resolvedPath: string;
      fileExists: boolean;
      mcpConfig: any;
      useStdio: boolean;
    }

    const setups: ProviderSetup[] = [];
    const backupedFiles = new Map<string, string>();

    console.log("=".repeat(60));
    console.log("🔍 准备配置...");
    console.log("=".repeat(60) + "\n");

    for (let i = 0; i < selectedProviders.length; i++) {
      const provider = selectedProviders[i];
      console.log(`[${i + 1}/${selectedProviders.length}] ${provider.displayName}`);

      // Handle custom path
      let configPath = provider.configPath;
      if (provider.name === "custom") {
        configPath = await setup.ask("  请输入配置文件路径: ");
        if (!configPath) {
          console.log("  ❌ 配置路径不能为空，跳过此工具\n");
          continue;
        }
      }

      // Resolve path
      const resolvedPath = configPath.replace(/^~/, os.homedir());
      const fileExists = fs.existsSync(resolvedPath);

      console.log(`  配置文件: ${resolvedPath}`);
      console.log(`  状态: ${fileExists ? "已存在" : "将创建"}`);

      // Determine transport mode
      let useStdio = provider.transport === "stdio";
      if (options.forceStdio !== undefined) {
        useStdio = options.forceStdio;
      }

      console.log(`  传输模式: ${useStdio ? "stdio" : "streamable-http"}\n`);

      // Generate MCP config
      let mcpConfig: any;
      if (useStdio) {
        const proxyPath = path.resolve(
          path.dirname(new URL(import.meta.url).pathname),
          "../../dist/bin/agent-bus-proxy.js"
        );
        mcpConfig = {
          command: "node",
          args: [proxyPath],
        };
      } else {
        mcpConfig = {
          type: "streamable-http",
          url: `http://localhost:${port}/mcp`,
        };
      }

      setups.push({
        provider,
        configPath,
        resolvedPath,
        fileExists,
        mcpConfig,
        useStdio,
      });
    }

    if (setups.length === 0) {
      console.log("❌ 没有有效的配置，退出\n");
      return;
    }

    // 5. Check for backups needed
    const filesToBackup = new Set<string>();
    for (const setup of setups) {
      if (setup.fileExists) {
        filesToBackup.add(setup.resolvedPath);
      }
    }

    if (filesToBackup.size > 0) {
      console.log("=".repeat(60));
      console.log("💾 配置文件备份");
      console.log("=".repeat(60));
      console.log(`\n检测到 ${filesToBackup.size} 个现有配置文件:`);
      filesToBackup.forEach((file) => console.log(`  - ${file}`));
      console.log("");

      const shouldBackup = await setup.confirm("是否备份这些配置文件？", true);
      if (shouldBackup) {
        for (const file of filesToBackup) {
          const backupPath = await backupConfigFile(file);
          backupedFiles.set(file, backupPath);
          console.log(`✓ ${path.basename(file)} → ${backupPath}`);
        }
        console.log("");
      }
    }

    // 6. Display all configurations
    console.log("=".repeat(60));
    console.log("📝 配置预览");
    console.log("=".repeat(60) + "\n");

    for (let i = 0; i < setups.length; i++) {
      const s = setups[i];
      console.log(`[${i + 1}] ${s.provider.displayName}`);
      console.log(`    文件: ${s.resolvedPath}`);
      console.log(`    模式: ${s.useStdio ? "stdio" : "HTTP"}`);
      console.log(`    配置:`);
      console.log(
        JSON.stringify(s.mcpConfig, null, 2)
          .split("\n")
          .map((line) => `      ${line}`)
          .join("\n")
      );
      console.log("");
    }

    // 7. Single unified confirmation
    console.log("=".repeat(60));
    const shouldWriteAll = await setup.confirm(
      `确认将以上配置写入 ${setups.length} 个文件？`,
      true
    );
    console.log("=".repeat(60) + "\n");

    if (!shouldWriteAll) {
      console.log("❌ 配置已取消\n");
      return;
    }

    // 8. Write all configurations
    console.log("✍️  正在写入配置...\n");
    const configuredTools: string[] = [];

    for (const s of setups) {
      try {
        // Create directory if needed
        if (!s.fileExists) {
          const dir = path.dirname(s.resolvedPath);
          if (!fs.existsSync(dir)) {
            fs.mkdirSync(dir, { recursive: true });
          }
        }

        // Read existing config and merge
        let fullConfig: McpServerConfig = {};
        if (s.fileExists) {
          fullConfig = await readConfigFile(s.resolvedPath);
        }

        if (!fullConfig.mcpServers) {
          fullConfig.mcpServers = {};
        }

        fullConfig.mcpServers["agent-bus"] = s.mcpConfig;

        // Write config
        await writeConfigFile(s.resolvedPath, fullConfig);
        console.log(`✅ ${s.provider.displayName}`);
        configuredTools.push(s.provider.displayName);
      } catch (error) {
        console.error(`❌ ${s.provider.displayName}: ${(error as Error).message}`);
      }
    }

    console.log("");

    // 12. Summary and next steps
    console.log("\n" + "=".repeat(60));
    console.log("📊 配置完成总结");
    console.log("=".repeat(60));
    console.log(
      `✅ 成功配置 ${configuredTools.length}/${selectedProviders.length} 个工具: ${configuredTools.join(", ")}`
    );
    if (backupedFiles.size > 0) {
      console.log(`\n💾 备份文件:`);
      backupedFiles.forEach((backup, original) => {
        console.log(`   ${path.basename(original)} → ${backup}`);
      });
    }
    console.log("\n" + "=".repeat(60));
    console.log("📚 后续步骤:");
    console.log("=".repeat(60));
    console.log(`1. ${isDaemonRunning ? "重启" : "启动"} AgentBus daemon:`);
    console.log(
      `   agent-bus ${isDaemonRunning ? "stop && agent-bus start" : "start"}`
    );
    console.log(`\n2. 重启已配置的 AI CLI 工具:`);
    configuredTools.forEach((tool) => {
      console.log(`   - ${tool}`);
    });
    console.log(`\n3. 验证 MCP 工具:`);
    console.log(`   在各个 AI CLI 中运行命令`);
    console.log(`   检查是否有 'bus_register' 等工具可用\n`);
    console.log(`4. 测试连接:`);
    console.log(`   使用 bus_register 工具注册 agent`);
    console.log(`   例如: bus_register("my-agent", "worker", ["coding"])\n`);
    console.log("=".repeat(60) + "\n");

    logger.info("Interactive setup completed successfully");
  } catch (error) {
    logger.error("Interactive setup failed:", error);
    console.error("\n❌ 配置失败:", (error as Error).message);
    console.error("   如需手动配置，请参考文档: docs/README.zh-CN.md\n");
    throw error;
  } finally {
    setup.close();
  }
}
