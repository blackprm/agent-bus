# AgentBus Skills 自动安装指南

## 概述

AgentBus 在启动时会自动将 Leader 和 Worker Skills 安装到检测到的 AI coding 工具的 skills 目录。

## 支持的工具和目录

| 工具 | Skills 安装目录 | MCP 配置文件 |
|------|----------------|-------------|
| Claude Code | `~/.claude/skills/` | `~/.claude/settings.json` |
| Codex CLI | `~/.codex/skills/` | `~/.codex/config.toml` |
| Cursor | `~/.cursor/skills/` | `~/.cursor/mcp.json` |

## Skills 目录结构

AgentBus 提供两个核心 skills：

```
skills/
├── agent-bus-leader/
│   └── SKILL.md          # Leader Agent 工作协议
└── agent-bus-worker/
    └── SKILL.md          # Worker Agent 工作协议
```

### agent-bus-leader

Leader Skill 包含完整的任务规划和分配工作流程：
- 注册到 AgentBus
- 发现可用的 Worker
- 分解复杂任务为子任务
- 分配任务给合适的 Worker
- 监控进度和结果
- 汇总并向用户报告

### agent-bus-worker

Worker Skill 包含自主工作循环协议：
- 注册到 AgentBus
- 进入持续工作循环（while true）
- 轮询任务（bus_poll）
- 执行任务
- 报告进度（bus_progress）
- 报告完成（bus_report）
- 处理中断信号
- 保持心跳活跃

## 自动安装流程

### 1. 启动 AgentBus Daemon

```bash
npx agent-bus-daemon start --port 9800
```

或使用快捷命令：

```bash
npm run daemon
```

### 2. 自动配置发生什么

当 daemon 启动时，自动配置系统会：

1. **检测已安装的 AI coding 工具**
   - 检查 `~/.claude/` 是否存在（Claude Code）
   - 检查 `~/.codex/` 是否存在（Codex CLI）
   - 检查 `~/.cursor/` 是否存在（Cursor）

2. **配置 MCP 服务器连接**
   - 添加 agent-bus MCP 服务器配置
   - 使用 Streamable HTTP 协议（`http://localhost:9800/mcp`）
   - 创建配置文件备份（如果已存在）

3. **安装 AgentBus Skills**
   - 复制 `skills/agent-bus-leader/` 到工具的 skills 目录
   - 复制 `skills/agent-bus-worker/` 到工具的 skills 目录
   - 如果 skill 已存在则跳过（不覆盖）

### 3. 输出示例

```
🔍 Detecting installed AI coding tools...
   ✓ Claude Code - detected
   ✓ Codex CLI - detected
   ⊘ Cursor - not installed

   ✅ Claude Code - configured successfully
      Config: /Users/username/.claude/settings.json
      Installing AgentBus skills...
      ✓ Installed skill: agent-bus-leader
      ✓ Installed skill: agent-bus-worker

   ✅ Codex CLI - configured successfully
      Config: /Users/username/.codex/config.toml
      Installing AgentBus skills...
      ✓ Installed skill: agent-bus-leader
      ✓ Installed skill: agent-bus-worker

📊 Configuration Summary:
   ✅ Newly configured: Claude Code, Codex CLI
   ⊘ Not installed: Cursor

✨ 2 tool(s) ready to use AgentBus!
   Please restart your AI coding tool to load the new MCP configuration.
```

## 使用 Skills

### 在 Claude Code 中

1. 重启 Claude Code（重新加载 MCP 配置）
2. 检查可用 skills：输入 `/` 查看命令列表
3. 使用 skills：
   - `/agent-bus-leader` - 启动 Leader 角色
   - `/agent-bus-worker` - 启动 Worker 角色

### 在 Codex CLI 中

1. 重启 Codex CLI
2. 检查可用 skills：
   ```bash
   codex list-skills
   ```
3. 使用 skills：
   ```bash
   codex /agent-bus-leader
   codex /agent-bus-worker
   ```

### 在 Cursor 中

1. 重启 Cursor Editor
2. Skills 会自动加载
3. 在对话中触发：
   - 输入 `/agent-bus-leader` 启动 Leader
   - 输入 `/agent-bus-worker` 启动 Worker

## 多 Agent 协作示例

### 场景：实现用户认证系统

#### Terminal 1: Leader（Claude Code）
```
> /agent-bus-leader

用户：实现一个用户认证系统，包括注册、登录、JWT token

Leader 会自动：
1. 注册为 Leader
2. 发现可用的 Workers
3. 分解任务：
   - 任务1: 实现后端 API（分配给 Worker-0）
   - 任务2: 实现前端页面（分配给 Worker-1）
   - 任务3: 编写测试（分配给 Worker-2）
4. 通过 SSE 接收进度通知
5. 汇总结果并报告
```

#### Terminal 2-4: Workers（Codex CLI）
```
> codex /agent-bus-worker

Worker 会自动：
1. 注册为 Worker
2. 进入工作循环
3. 等待 Leader 分配的任务
4. 接收任务后自动执行
5. 报告进度和结果
6. 继续等待下一个任务
```

## 禁用自动配置

如果你想禁用自动配置，使用 `--no-auto-config` 标志：

```bash
npx agent-bus-daemon start --port 9800 --no-auto-config
```

## 手动安装 Skills

如果需要手动安装 skills：

### Claude Code
```bash
cp -r skills/agent-bus-leader ~/.claude/skills/
cp -r skills/agent-bus-worker ~/.claude/skills/
```

### Codex CLI
```bash
cp -r skills/agent-bus-leader ~/.codex/skills/
cp -r skills/agent-bus-worker ~/.codex/skills/
```

### Cursor
```bash
cp -r skills/agent-bus-leader ~/.cursor/skills/
cp -r skills/agent-bus-worker ~/.cursor/skills/
```

## 更新 Skills

当 AgentBus skills 更新时：

1. **自动更新**（推荐）：
   ```bash
   # 删除旧的 skills
   rm -rf ~/.claude/skills/agent-bus-*
   rm -rf ~/.codex/skills/agent-bus-*
   rm -rf ~/.cursor/skills/agent-bus-*

   # 重新启动 daemon，会自动安装最新版本
   npm run daemon
   ```

2. **手动更新**：
   ```bash
   # 复制新版本覆盖旧版本
   cp -r skills/agent-bus-leader ~/.claude/skills/
   cp -r skills/agent-bus-worker ~/.claude/skills/
   ```

## 验证安装

### Claude Code
```bash
ls -la ~/.claude/skills/
# 应该看到 agent-bus-leader/ 和 agent-bus-worker/
```

### Codex CLI
```bash
ls -la ~/.codex/skills/
codex list-skills | grep agent-bus
```

### Cursor
```bash
ls -la ~/.cursor/skills/
```

## Skill 文件格式

每个 skill 目录包含一个 `SKILL.md` 文件，格式如下：

```markdown
---
name: agent-bus-leader
description: AgentBus Leader Agent - 规划、分配、监控多 Agent 协作
---

# AgentBus Leader 工作协议

[详细的工作流程说明...]
```

### YAML Frontmatter 字段

- `name`: Skill 名称（必需）
- `description`: Skill 描述，AI 用来判断何时使用（必需）
- `argument-hint`: 参数提示（可选）
- `disable-model-invocation`: 禁止 AI 自动调用（可选）
- `user-invocable`: 是否可被用户手动调用（可选）

## 故障排查

### Skills 未出现

1. **检查目录**：确认 skills 已复制到正确位置
2. **重启工具**：重启 AI coding 工具以重新加载
3. **检查权限**：确保 skills 目录有读取权限
4. **查看日志**：检查 daemon 启动时的日志输出

### MCP 连接失败

1. **确认 daemon 运行**：`ps aux | grep agent-bus-daemon`
2. **检查端口**：`lsof -i :9800`
3. **重新配置**：删除配置文件并重新运行 daemon

### Skills 已存在但内容过时

```bash
# 删除旧版本
rm -rf ~/.claude/skills/agent-bus-*

# 重新安装
npm run daemon
```

## 相关文档

- [AgentBus Leader Skill](../skills/agent-bus-leader/SKILL.md) - Leader 工作协议
- [AgentBus Worker Skill](../skills/agent-bus-worker/SKILL.md) - Worker 工作协议
- [MCP 工具参考](./TOOL-REFERENCE.md) - AgentBus MCP 工具详细说明
- [自动配置指南](./AUTO-CONFIG-GUIDE.md) - MCP 自动配置详情
- [SSE 推送指南](./SSE-PUSH-GUIDE.md) - 实时通知机制
- [Leader 通知指南](./LEADER-NOTIFICATION.md) - Leader 接收通知的方式

## 技术细节

### Skills 发现机制

不同工具的 skills 发现机制：

| 工具 | 发现机制 | 优先级 |
|------|---------|--------|
| Claude Code | 自动扫描 `~/.claude/skills/` 和 `.claude/skills/` | Project > Personal > Enterprise |
| Codex CLI | 扫描 `~/.codex/skills/` 和 `.agents/skills/` | Repository > User > System |
| Cursor | 读取 `.cursor/skills/` 和 `.cursor/skill-packs/` | Skills > Skill Packs |

### Response Piggybacking

AgentBus 使用 Response Piggybacking 模式让 Worker 在任何工具调用时都能被动接收新任务通知，减少轮询频率：

```json
{
  "result": "...",
  "_bus": {
    "pending_tasks": 1,
    "pending_interrupts": 0,
    "next": {
      "msgId": "msg-002",
      "from": "leader-0",
      "action": "implement-api",
      "preview": "Implement auth API..."
    }
  }
}
```

### SSE Push 通知

Leader 通过 SSE 实时接收 Worker 的进度和完成通知：

```typescript
// Leader 订阅 SSE
const eventSource = new EventSource(`http://localhost:9800/events/${leaderAgentId}`);

eventSource.onmessage = (e) => {
  const event = JSON.parse(e.data);

  if (event.type === 'message_progress') {
    // Worker 报告进度
    console.log(`Progress: ${event.data.percent}% - ${event.data.log}`);
  }

  if (event.type === 'message_completed') {
    // Worker 完成任务
    console.log(`Task completed: ${event.data.msgId}`);
  }
};
```

## 贡献

如果你想改进 AgentBus skills：

1. 编辑 `skills/agent-bus-leader/SKILL.md` 或 `skills/agent-bus-worker/SKILL.md`
2. 测试修改：手动复制到你的工具目录
3. 提交 PR 到 AgentBus 仓库
4. 其他用户重新运行 daemon 时会自动获得更新

## 许可证

AgentBus Skills 遵循 MIT 许可证。
