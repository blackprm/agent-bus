# 自动配置指南

## 功能概述

AgentBus daemon 启动时会**自动检测并配置**已安装的 AI coding 工具，无需手动编辑配置文件。

支持的工具：
- ✅ **Claude Code** - Anthropic Claude CLI
- ✅ **Codex CLI** - OpenAI Codex CLI
- ✅ **Cursor** - Cursor AI Editor

## 快速开始

### 方式 1：自动配置（推荐）

直接启动 daemon，自动配置所有已安装的工具：

```bash
npm run build
node dist/bin/agent-bus-daemon.js start
```

输出示例：
```
🔧 Auto-configuring AI coding tools...
🔍 Detecting installed AI coding tools...
   ✓ Claude Code - detected
   ✅ Claude Code - configured successfully
      Config: /Users/you/.claude/settings.json

   ✓ Codex CLI - detected
   ✅ Codex CLI - configured successfully
      Config: /Users/you/.codex/config.toml

   ⊘ Cursor - not installed

📊 Configuration Summary:
   ✅ Newly configured: Claude Code, Codex CLI
   ⊘ Not installed: Cursor

✨ 2 tool(s) ready to use AgentBus!
   Please restart your AI coding tool to load the new MCP configuration.

Starting AgentBus daemon...
AgentBus HTTP server listening on port 9800
SSE event stream available at http://localhost:9800/events/:agentId
```

### 方式 2：跳过自动配置

如果不想自动配置，使用 `--no-auto-config` 参数：

```bash
node dist/bin/agent-bus-daemon.js start --no-auto-config
```

### 方式 3：手动配置

使用交互式配置向导：

```bash
node dist/bin/agent-bus-daemon.js setup
```

## 配置详情

### Claude Code

**配置文件**：`~/.claude/settings.json`

**自动添加的配置**：
```json
{
  "mcpServers": {
    "agent-bus": {
      "type": "streamable-http",
      "url": "http://localhost:9800/mcp"
    }
  }
}
```

**重启方式**：
- 重新打开 Claude Code 终端窗口
- 或运行 `claude auth refresh`

### Codex CLI

**配置文件**：`~/.codex/config.toml`

**自动添加的配置**：
```toml
[mcp_servers.agent-bus]
url = "http://localhost:9800/mcp"
```

**重启方式**：
- 重新打开 Codex CLI 终端窗口
- 配置会自动重新加载

### Cursor Editor

**配置文件**：`~/.cursor/mcp.json`

**自动添加的配置**：
```json
{
  "mcpServers": {
    "agent-bus": {
      "type": "streamable-http",
      "url": "http://localhost:9800/mcp"
    }
  }
}
```

**重启方式**：
- 重启 Cursor 应用
- 或使用 `Cmd+Shift+P` → "Reload Window"

## 工作原理

### 检测逻辑

自动配置会按顺序执行：

1. **检测已安装的工具**
   ```
   检查 ~/.claude 目录 → Claude Code
   检查 ~/.codex 目录 → Codex CLI
   检查 ~/.cursor 目录 → Cursor
   ```

2. **检查是否已配置**
   - 读取配置文件
   - 查找 `agent-bus` MCP 服务器配置
   - 如果已存在，跳过

3. **添加配置**
   - 备份原配置文件（`*.backup.{timestamp}`）
   - 添加 `agent-bus` MCP 服务器
   - 写入配置文件

4. **输出结果**
   - ✅ 配置成功
   - ℹ️  已经配置
   - ⊘ 未安装
   - ❌ 配置失败

### 安全特性

1. **自动备份**
   ```
   原文件: ~/.claude/settings.json
   备份: ~/.claude/settings.json.backup.1707950399000
   ```

2. **非侵入式**
   - 只添加 `agent-bus` 配置
   - 不修改现有配置
   - 不删除其他 MCP 服务器

3. **幂等性**
   - 多次运行不会重复添加
   - 检测到已配置会跳过

## 验证配置

### 方法 1：检查配置文件

**Claude Code**：
```bash
cat ~/.claude/settings.json | grep -A 3 agent-bus
```

**Codex CLI**：
```bash
cat ~/.codex/config.toml | grep -A 1 agent-bus
```

**Cursor**：
```bash
cat ~/.cursor/mcp.json | grep -A 3 agent-bus
```

### 方法 2：在 AI 工具中测试

启动你的 AI coding 工具，尝试调用 AgentBus 工具：

```
# 在 Claude Code / Codex CLI / Cursor 中：
请帮我注册到 AgentBus
```

AI 应该能够看到并调用以下工具：
- `bus_register`
- `bus_discover`
- `bus_send`
- `bus_poll`
- `bus_report`
- `bus_heartbeat`
- `bus_interrupt`
- `bus_progress`

### 方法 3：使用 Codex MCP 命令

```bash
# 列出已配置的 MCP 服务器
codex mcp list
```

输出应包含：
```
Name       Url                        Status
agent-bus  http://localhost:9800/mcp  enabled
```

## 故障排查

### 问题 1：配置失败

**症状**：
```
❌ Claude Code - configuration failed: EACCES: permission denied
```

**解决方案**：
```bash
# 检查文件权限
ls -la ~/.claude/settings.json

# 修复权限
chmod 644 ~/.claude/settings.json

# 重新运行
node dist/bin/agent-bus-daemon.js start
```

### 问题 2：工具未检测到

**症状**：
```
⊘ Claude Code - not installed
```

**解决方案**：
```bash
# 手动创建配置目录
mkdir -p ~/.claude

# 或者安装 Claude Code
# https://claude.ai/claude-code
```

### 问题 3：配置被覆盖

**症状**：重启后配置消失

**原因**：某些工具会重新生成配置文件

**解决方案**：
1. 检查工具的配置优先级
2. 使用工具自带的配置管理命令
3. 或在 `.gitignore` / 工具设置中保护配置

### 问题 4：端口冲突

**症状**：
```bash
Error: listen EADDRINUSE: address already in use :::9800
```

**解决方案**：
```bash
# 使用不同端口启动
node dist/bin/agent-bus-daemon.js start --port 9801

# 注意：需要手动更新 AI 工具配置中的端口号
```

## 高级用法

### 自定义端口

```bash
# 使用端口 8080
node dist/bin/agent-bus-daemon.js start --port 8080
```

**注意**：自动配置会使用指定的端口。如果之前已经配置过，需要手动更新配置文件中的端口号。

### 仅配置特定工具

目前自动配置会检测所有工具。如果只想配置特定工具，使用交互式配置：

```bash
node dist/bin/agent-bus-daemon.js setup
# 然后选择你想配置的工具
```

### 恢复备份配置

如果自动配置出现问题，恢复备份：

```bash
# 找到备份文件
ls ~/.claude/*.backup.*

# 恢复
cp ~/.claude/settings.json.backup.1707950399000 ~/.claude/settings.json
```

### 完全重置配置

```bash
# 删除 agent-bus 配置（Claude Code）
# 使用 jq 工具
jq 'del(.mcpServers["agent-bus"])' ~/.claude/settings.json > /tmp/settings.json
mv /tmp/settings.json ~/.claude/settings.json

# 或者手动编辑配置文件
code ~/.claude/settings.json
```

## 配置文件格式参考

### Claude Code (JSON)

```json
{
  "permissions": {
    "allow": []
  },
  "mcpServers": {
    "agent-bus": {
      "type": "streamable-http",
      "url": "http://localhost:9800/mcp"
    },
    "other-server": {
      "command": "node",
      "args": ["path/to/server.js"]
    }
  }
}
```

### Codex CLI (TOML)

```toml
model = "gpt-5.3-codex"

[mcp_servers.agent-bus]
url = "http://localhost:9800/mcp"

[mcp_servers.other-server]
command = "node"
args = ["path/to/server.js"]
```

### Cursor (JSON)

```json
{
  "mcpServers": {
    "agent-bus": {
      "type": "streamable-http",
      "url": "http://localhost:9800/mcp"
    }
  }
}
```

## 使用建议

### 推荐配置

**Leader Agent**：使用 Claude Code
- 强大的规划和调度能力
- 原生支持 HTTP 模式
- 优秀的多轮对话能力

**Worker Agents**：使用 Codex CLI 或 Cursor
- 快速执行代码生成任务
- 支持并行工作
- 可以有多个 Worker 实例

### 典型场景

```bash
# 终端 1: 启动 daemon
node dist/bin/agent-bus-daemon.js start

# 终端 2: Leader (Claude Code)
claude

# 终端 3: Worker A (Codex CLI)
codex

# 终端 4: Worker B (Cursor)
# 在 Cursor 中打开项目
```

## 下一步

配置完成后，查看以下文档开始使用：

1. **[SSE 推送指南](./SSE-PUSH-GUIDE.md)** - 实时任务通知
2. **[README.zh-CN.md](./README.zh-CN.md)** - 完整功能文档
3. **[demo/sse-test.js](../demo/sse-test.js)** - 测试示例

## 常见问题

### Q: 自动配置会覆盖我的现有配置吗？

**A**: 不会。自动配置只会：
- 检查是否已存在 `agent-bus` 配置
- 如果不存在，添加新配置
- 不会修改或删除其他配置

### Q: 支持其他 AI 工具吗？

**A**: 目前支持 Claude Code、Codex CLI、Cursor。其他工具可以使用交互式配置：

```bash
node dist/bin/agent-bus-daemon.js setup
# 选择 "自定义配置"
```

### Q: 配置失败会怎样？

**A**: daemon 会继续启动，只是跳过自动配置。你可以：
- 稍后手动运行 `agent-bus setup`
- 或手动编辑配置文件

### Q: 如何禁用自动配置？

**A**: 使用 `--no-auto-config` 参数：

```bash
node dist/bin/agent-bus-daemon.js start --no-auto-config
```

或在环境变量中设置：

```bash
AGENT_BUS_NO_AUTO_CONFIG=1 node dist/bin/agent-bus-daemon.js start
```

### Q: 配置后需要重启 AI 工具吗？

**A**: 是的。大多数 AI 工具只在启动时加载 MCP 配置，需要重启才能生效。

## 总结

自动配置功能让 AgentBus 的接入变得非常简单：

1. ✅ **零配置启动** - 直接运行 `start` 命令
2. ✅ **自动检测** - 检测已安装的 AI 工具
3. ✅ **智能配置** - 只配置需要的部分
4. ✅ **安全备份** - 自动备份原配置
5. ✅ **跨平台支持** - macOS、Linux、Windows

现在可以立即开始使用多智能体协作了！🚀
