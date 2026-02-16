/**
 * Auto-configuration for AI coding tools
 * Automatically detects and configures MCP for Claude Code, Codex CLI, and Cursor
 * Also installs AgentBus skills to each tool's skill directory
 */

import * as fs from "node:fs";
import * as path from "node:path";
import * as os from "node:os";
import { fileURLToPath } from "node:url";
import { logger } from "../utils/logger.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

interface AITool {
  name: string;
  displayName: string;
  configPath: string;
  configKey: string;
  transport: "http" | "stdio";
  skillsDir: string; // Where to install skills
  checkInstalled: () => Promise<boolean>;
}

interface ConfigResult {
  tool: string;
  status: "configured" | "already_configured" | "not_installed" | "failed";
  path?: string;
  error?: string;
}

const AI_TOOLS: AITool[] = [
  {
    name: "claude-code",
    displayName: "Claude Code",
    configPath: "~/.claude/settings.json",
    configKey: "mcpServers",
    transport: "http",
    skillsDir: "~/.claude/skills",
    checkInstalled: async () => {
      try {
        const configPath = expandTilde("~/.claude");
        return fs.existsSync(configPath);
      } catch {
        return false;
      }
    }
  },
  {
    name: "codex",
    displayName: "Codex CLI",
    configPath: "~/.codex/config.toml",
    configKey: "mcp_servers",
    transport: "http",
    skillsDir: "~/.codex/skills",
    checkInstalled: async () => {
      try {
        const configPath = expandTilde("~/.codex");
        return fs.existsSync(configPath);
      } catch {
        return false;
      }
    }
  },
  {
    name: "cursor",
    displayName: "Cursor Editor",
    configPath: "~/.cursor/mcp.json",
    configKey: "mcpServers",
    transport: "http",
    skillsDir: "~/.cursor/skills",
    checkInstalled: async () => {
      try {
        const configPath = expandTilde("~/.cursor");
        return fs.existsSync(configPath);
      } catch {
        return false;
      }
    }
  },
  {
    name: "coco",
    displayName: "Coco CLI",
    configPath: "~/Library/Application Support/coco/coco.yaml",
    configKey: "mcp_servers",
    transport: "http",
    skillsDir: "~/Library/Caches/coco/plugins",
    checkInstalled: async () => {
      try {
        // Check if coco command exists
        const { execSync } = await import("node:child_process");
        execSync("which coco", { stdio: "ignore" });
        return true;
      } catch {
        return false;
      }
    }
  }
];

/**
 * Expand tilde (~) in file paths
 */
function expandTilde(filePath: string): string {
  if (filePath.startsWith("~/")) {
    return path.join(os.homedir(), filePath.slice(2));
  }
  return filePath;
}

/**
 * Check if agent-bus is already configured in a JSON config file
 */
async function isAlreadyConfiguredJSON(filePath: string): Promise<boolean> {
  try {
    const content = await fs.promises.readFile(filePath, "utf-8");
    const config = JSON.parse(content);
    return config.mcpServers?.["agent-bus"] !== undefined;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return false;
    }
    throw error;
  }
}

/**
 * Check if agent-bus is already configured in a TOML config file (Codex)
 */
async function isAlreadyConfiguredTOML(filePath: string): Promise<boolean> {
  try {
    const content = await fs.promises.readFile(filePath, "utf-8");
    return content.includes("[mcp_servers.agent-bus]");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return false;
    }
    throw error;
  }
}

/**
 * Get the project's skills directory path
 * When running from dist/, we need to find the project root
 */
function getProjectSkillsDir(): string {
  // From dist/setup/auto-config.js, go up to project root
  // dist/setup/ -> dist/ -> project-root/
  let projectRoot = __dirname;

  // Go up until we find package.json (project root)
  while (projectRoot !== path.dirname(projectRoot)) {
    if (fs.existsSync(path.join(projectRoot, "package.json"))) {
      break;
    }
    projectRoot = path.dirname(projectRoot);
  }

  return path.join(projectRoot, "skills");
}

/**
 * Copy a directory recursively
 */
async function copyDir(src: string, dest: string): Promise<void> {
  await fs.promises.mkdir(dest, { recursive: true });
  const entries = await fs.promises.readdir(src, { withFileTypes: true });

  for (const entry of entries) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);

    if (entry.isDirectory()) {
      await copyDir(srcPath, destPath);
    } else {
      await fs.promises.copyFile(srcPath, destPath);
    }
  }
}

/**
 * Install AgentBus skills to a tool's skill directory
 * @returns Array of installed skill names
 */
async function installSkills(targetSkillsDir: string): Promise<string[]> {
  const projectSkillsDir = getProjectSkillsDir();
  const expandedTargetDir = expandTilde(targetSkillsDir);
  const installedSkills: string[] = [];

  // Ensure target directory exists
  await fs.promises.mkdir(expandedTargetDir, { recursive: true });

  // Get all skill directories
  const skillDirs = await fs.promises.readdir(projectSkillsDir, { withFileTypes: true });

  for (const skillDir of skillDirs) {
    if (!skillDir.isDirectory()) continue;

    const skillName = skillDir.name;
    const srcPath = path.join(projectSkillsDir, skillName);
    const destPath = path.join(expandedTargetDir, skillName);

    // Check if skill already exists
    if (fs.existsSync(destPath)) {
      logger.info(`      Skill '${skillName}' already exists, skipping...`);
      continue;
    }

    // Copy skill directory
    await copyDir(srcPath, destPath);
    installedSkills.push(skillName);
    logger.info(`      ✓ Installed skill: ${skillName}`);
  }

  return installedSkills;
}

/**
 * Configure Claude Code
 */
async function configureClaudeCode(port: number): Promise<ConfigResult> {
  const configPath = expandTilde("~/.claude/settings.json");

  try {
    const isAlreadyConfigured = await isAlreadyConfiguredJSON(configPath);

    if (!isAlreadyConfigured) {
      // Read existing config or create new one
      let config: any = {};
      try {
        const content = await fs.promises.readFile(configPath, "utf-8");
        config = JSON.parse(content);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
          throw error;
        }
      }

      // Add agent-bus MCP server
      if (!config.mcpServers) {
        config.mcpServers = {};
      }

      config.mcpServers["agent-bus"] = {
        type: "streamable-http",
        url: `http://localhost:${port}/mcp`
      };

      // Ensure directory exists
      await fs.promises.mkdir(path.dirname(configPath), { recursive: true });

      // Backup existing file
      if (fs.existsSync(configPath)) {
        const backup = `${configPath}.backup.${Date.now()}`;
        await fs.promises.copyFile(configPath, backup);
        logger.info(`      Backup created: ${backup}`);
      }

      // Write config
      await fs.promises.writeFile(configPath, JSON.stringify(config, null, 2) + "\n", "utf-8");
    }

    // Install skills (regardless of whether MCP was already configured)
    logger.info("      Installing AgentBus skills...");
    const installedSkills = await installSkills("~/.claude/skills");

    return {
      tool: "Claude Code",
      status: isAlreadyConfigured ? "already_configured" : "configured",
      path: configPath
    };
  } catch (error) {
    return {
      tool: "Claude Code",
      status: "failed",
      path: configPath,
      error: (error as Error).message
    };
  }
}

/**
 * Configure Codex CLI
 */
async function configureCodex(port: number): Promise<ConfigResult> {
  const configPath = expandTilde("~/.codex/config.toml");

  try {
    const isAlreadyConfigured = await isAlreadyConfiguredTOML(configPath);

    if (!isAlreadyConfigured) {
      // Read existing config or create new one
      let content = "";
      try {
        content = await fs.promises.readFile(configPath, "utf-8");
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
          throw error;
        }
      }

      // Add agent-bus MCP server configuration
      const agentBusConfig = `
[mcp_servers.agent-bus]
url = "http://localhost:${port}/mcp"
`;

      content += agentBusConfig;

      // Ensure directory exists
      await fs.promises.mkdir(path.dirname(configPath), { recursive: true });

      // Backup existing file
      if (fs.existsSync(configPath)) {
        const backup = `${configPath}.backup.${Date.now()}`;
        await fs.promises.copyFile(configPath, backup);
        logger.info(`      Backup created: ${backup}`);
      }

      // Write config
      await fs.promises.writeFile(configPath, content, "utf-8");
    }

    // Install skills (regardless of whether MCP was already configured)
    logger.info("      Installing AgentBus skills...");
    const installedSkills = await installSkills("~/.codex/skills");

    return {
      tool: "Codex CLI",
      status: isAlreadyConfigured ? "already_configured" : "configured",
      path: configPath
    };
  } catch (error) {
    return {
      tool: "Codex CLI",
      status: "failed",
      path: configPath,
      error: (error as Error).message
    };
  }
}

/**
 * Configure Cursor Editor
 */
async function configureCursor(port: number): Promise<ConfigResult> {
  const configPath = expandTilde("~/.cursor/mcp.json");

  try {
    const isAlreadyConfigured = await isAlreadyConfiguredJSON(configPath);

    if (!isAlreadyConfigured) {
      // Read existing config or create new one
      let config: any = {};
      try {
        const content = await fs.promises.readFile(configPath, "utf-8");
        config = JSON.parse(content);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
          throw error;
        }
      }

      // Add agent-bus MCP server
      if (!config.mcpServers) {
        config.mcpServers = {};
      }

      config.mcpServers["agent-bus"] = {
        type: "streamable-http",
        url: `http://localhost:${port}/mcp`
      };

      // Ensure directory exists
      await fs.promises.mkdir(path.dirname(configPath), { recursive: true });

      // Backup existing file
      if (fs.existsSync(configPath)) {
        const backup = `${configPath}.backup.${Date.now()}`;
        await fs.promises.copyFile(configPath, backup);
        logger.info(`      Backup created: ${backup}`);
      }

      // Write config
      await fs.promises.writeFile(configPath, JSON.stringify(config, null, 2) + "\n", "utf-8");
    }

    // Install skills (regardless of whether MCP was already configured)
    logger.info("      Installing AgentBus skills...");
    const installedSkills = await installSkills("~/.cursor/skills");

    return {
      tool: "Cursor",
      status: isAlreadyConfigured ? "already_configured" : "configured",
      path: configPath
    };
  } catch (error) {
    return {
      tool: "Cursor",
      status: "failed",
      path: configPath,
      error: (error as Error).message
    };
  }
}

/**
 * Configure Coco CLI
 */
async function configureCoco(port: number): Promise<ConfigResult> {
  const { execSync } = await import("node:child_process");

  try {
    // Check if agent-bus MCP server is already configured
    // We'll consider it configured if the command succeeds without adding
    let isAlreadyConfigured = false;

    // Try to check if already configured (we'll implement a simple check)
    // For now, we'll always try to add and let coco handle duplicates

    // Add MCP server using coco CLI
    const mcpConfig = JSON.stringify({
      type: "http",
      url: `http://localhost:${port}/mcp`
    });

    try {
      execSync(`coco mcp add-json agent-bus '${mcpConfig}'`, {
        stdio: "pipe",
        encoding: "utf-8"
      });
      logger.info("      ✓ MCP server configured");
    } catch (error: any) {
      // If it fails because already exists, that's okay
      if (error.message && error.message.includes("already exists")) {
        isAlreadyConfigured = true;
        logger.info("      MCP server already configured");
      } else {
        throw error;
      }
    }

    // Install skills using coco plugin install
    logger.info("      Installing AgentBus skills...");
    const projectSkillsDir = getProjectSkillsDir();
    const skillDirs = await fs.promises.readdir(projectSkillsDir, { withFileTypes: true });
    const installedSkills: string[] = [];

    for (const skillDir of skillDirs) {
      if (!skillDir.isDirectory()) continue;

      const skillName = skillDir.name;
      const srcPath = path.join(projectSkillsDir, skillName);

      try {
        // Install plugin from local directory
        execSync(`coco plugin install --type local --name ${skillName} ${srcPath}`, {
          stdio: "pipe",
          encoding: "utf-8"
        });
        installedSkills.push(skillName);
        logger.info(`      ✓ Installed skill: ${skillName}`);
      } catch (error: any) {
        if (error.message && error.message.includes("already installed")) {
          logger.info(`      Skill '${skillName}' already exists, skipping...`);
        } else {
          logger.warn(`      ⚠ Failed to install skill '${skillName}': ${error.message}`);
        }
      }
    }

    return {
      tool: "Coco CLI",
      status: isAlreadyConfigured ? "already_configured" : "configured",
      path: expandTilde("~/Library/Application Support/coco/coco.yaml")
    };
  } catch (error) {
    return {
      tool: "Coco CLI",
      status: "failed",
      path: expandTilde("~/Library/Application Support/coco/coco.yaml"),
      error: (error as Error).message
    };
  }
}

/**
 * Auto-configure all detected AI coding tools
 */
export async function autoConfigureTools(port: number): Promise<ConfigResult[]> {
  const results: ConfigResult[] = [];

  logger.info("🔍 Detecting installed AI coding tools...");

  for (const tool of AI_TOOLS) {
    const installed = await tool.checkInstalled();

    if (!installed) {
      logger.info(`   ⊘ ${tool.displayName} - not installed`);
      results.push({
        tool: tool.displayName,
        status: "not_installed"
      });
      continue;
    }

    logger.info(`   ✓ ${tool.displayName} - detected`);

    // Configure based on tool type
    let result: ConfigResult;
    switch (tool.name) {
      case "claude-code":
        result = await configureClaudeCode(port);
        break;
      case "codex":
        result = await configureCodex(port);
        break;
      case "cursor":
        result = await configureCursor(port);
        break;
      case "coco":
        result = await configureCoco(port);
        break;
      default:
        result = {
          tool: tool.displayName,
          status: "failed",
          error: "Unsupported tool"
        };
    }

    results.push(result);

    // Log result
    switch (result.status) {
      case "configured":
        logger.info(`   ✅ ${result.tool} - configured successfully`);
        logger.info(`      Config: ${result.path}`);
        break;
      case "already_configured":
        logger.info(`   ℹ️  ${result.tool} - already configured`);
        break;
      case "failed":
        logger.error(`   ❌ ${result.tool} - configuration failed: ${result.error}`);
        break;
    }
  }

  return results;
}

/**
 * Print configuration summary
 */
export function printConfigSummary(results: ConfigResult[]): void {
  logger.info("\n📊 Configuration Summary:");

  const configured = results.filter(r => r.status === "configured");
  const alreadyConfigured = results.filter(r => r.status === "already_configured");
  const notInstalled = results.filter(r => r.status === "not_installed");
  const failed = results.filter(r => r.status === "failed");

  if (configured.length > 0) {
    logger.info(`   ✅ Newly configured: ${configured.map(r => r.tool).join(", ")}`);
  }

  if (alreadyConfigured.length > 0) {
    logger.info(`   ℹ️  Already configured: ${alreadyConfigured.map(r => r.tool).join(", ")}`);
  }

  if (notInstalled.length > 0) {
    logger.info(`   ⊘ Not installed: ${notInstalled.map(r => r.tool).join(", ")}`);
  }

  if (failed.length > 0) {
    logger.warn(`   ❌ Failed: ${failed.map(r => r.tool).join(", ")}`);
  }

  const totalConfigured = configured.length + alreadyConfigured.length;
  if (totalConfigured > 0) {
    logger.info(`\n✨ ${totalConfigured} tool(s) ready to use AgentBus!`);
    logger.info("   Please restart your AI coding tool to load the new MCP configuration.");
  } else if (notInstalled.length === results.length) {
    logger.warn("\n⚠️  No AI coding tools detected.");
    logger.warn("   Please install Claude Code, Codex CLI, or Cursor to use AgentBus.");
  }
}
