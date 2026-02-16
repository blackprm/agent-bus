# AgentBus

<p align="center">
  <img src="images/concepts.png" alt="AgentBus 架构" width="600"/>
</p>

<p align="center">
  <strong>基于 MCP 协议的总线式多智能体协作系统</strong>
  <br/>
  像 CPU 总线上的设备一样连接异构 AI 编程工具（Claude Code、Codex CLI、Coco CLI、Cursor）
</p>

<p align="center">
  <a href="../README.md">English</a> •
  <a href="#快速开始">快速开始</a> •
  <a href="#功能特性">功能特性</a> •
  <a href="#系统架构">系统架构</a>
</p>

---

## 什么是 AgentBus？

AgentBus 是一个使用 MCP（Model Context Protocol）实现**总线式多智能体协作架构**的命令行工具。它允许你：

- 🔌 **连接多个 AI 智能体**到统一的消息总线
- 👔 **Leader-Worker 模式**：一个 leader 将任务分配给多个 worker
- 🔄 **并行执行**：Worker 独立并发地执行任务
- 📊 **实时监控**：TUI 仪表盘显示智能体状态、消息队列和事件日志

## 为什么需要 AgentBus？

| 问题 | 解决方案 |
|------|---------|
| AI 编程工具各自独立工作 | 统一的 MCP 协议集成，零侵入 |
| 单个智能体处理复杂任务效率低 | Leader 拆分工作，多个 worker 并行执行 |
| 无法观察多智能体状态 | 实时 TUI 仪表盘监控智能体/队列/事件 |

## 快速开始

### 安装

```bash
npm install -g agent-bus

# 或从源码克隆构建
git clone https://github.com/yourusername/agent-bus.git
cd agent-bus
npm install
npm run build
```

### 基本使用

#### 1. 启动 AgentBus 守护进程

```bash
# 自动检测并配置 AI 工具（Claude Code、Codex CLI、Coco CLI、Cursor）
agent-bus --auto-config

# 或使用自定义端口启动
agent-bus --port 9800
```

守护进程将：
- ✅ 检测已安装的 AI 编程工具（Claude Code、Codex CLI、Coco CLI、Cursor）
- ✅ 自动添加 MCP 服务器配置
- ✅ 安装智能体技能（leader/worker）
- ✅ 在 9800 端口启动 HTTP MCP 服务器

#### 2. 手动配置 AI 工具（如需要）

添加到你的 AI 工具 MCP 配置文件（例如 `~/.config/claude-code/mcp.json`）：

```json
{
  "mcpServers": {
    "agent-bus": {
      "command": "node",
      "args": ["/path/to/agent-bus/dist/bin/agent-bus-proxy.js"],
      "env": {}
    }
  }
}
```

#### 3. 在 AI 编程工具中使用

**Leader（例如 Claude Code）：**
```
加载技能：/agent-bus-leader

"实现一个用户认证系统"

→ Leader 将：
  - 分解为子任务
  - 发现可用的 worker
  - 分配任务给 worker
  - 监控进度
  - 汇总结果
```

**Worker（例如 Codex CLI 或 Coco CLI）：**
```
加载技能：/agent-bus-worker

→ Worker 将：
  - 注册自己的能力
  - 持续轮询任务
  - 执行分配的任务
  - 报告进度和结果
```

**Coco CLI 用户注意：**
```bash
# 自动配置后，验证安装
coco plugin list  # 应显示 agent-bus-leader 和 agent-bus-worker

# 在 Coco 中加载技能
coco "你的任务" --config plugin=agent-bus-worker
```

## 功能特性

### 🎯 核心能力

- **消息队列**：基于优先级的任务队列，支持 TTL 和状态跟踪
- **Response Piggybacking**：对于 stdio 模式的智能体，任务通知嵌入在工具响应中
- **SSE 推送**：为 HTTP 连接的智能体提供实时通知
- **TUI 仪表盘**：实时监控智能体、队列和事件
- **自动配置**：自动检测并配置 AI 工具

### 🛠️ MCP 工具

**地址总线工具：**
- `bus_register` - 注册智能体及其能力
- `bus_discover` - 根据能力发现智能体
- `bus_heartbeat` - 保持连接活跃

**数据总线工具：**
- `bus_send` - 发送任务给智能体
- `bus_poll` - 轮询待处理任务
- `bus_report` - 报告任务完成
- `bus_progress` - 报告任务进度
- `bus_get_message` - 查询消息状态

详见 [TOOL-REFERENCE.md](TOOL-REFERENCE.md) 完整 API 文档。

### 📋 智能体技能

AgentBus 包含预置的常用工作流技能：

- **agent-bus-leader**：任务规划、委派和监控技能
- **agent-bus-worker**：接收、执行和报告任务的技能

技能在自动配置期间会自动安装到 AI 工具的技能目录。

## 系统架构

### CPU 总线类比

AgentBus 的灵感来自 CPU 总线架构：

```
┌─────────────────────────────────────────────────────────┐
│                       AgentBus                          │
├─────────────────────────────────────────────────────────┤
│  地址总线     │  数据总线                               │
│  (发现)       │  (消息)                                 │
└───────┬───────┴──────┬──────────────────────────────────┘
        │              │
    ┌───┴───┐     ┌────┴────┐      ┌─────────┐
    │Leader │     │Worker 1 │      │Worker 2 │
    │(Claude)│     │(Codex)  │      │(Gemini) │
    └───────┘     └─────────┘      └─────────┘
```

### 组件

- **AgentBus 核心**：消息路由、队列管理、任务协调
- **MCP 服务器**：通过 MCP 协议（HTTP/stdio）暴露工具
- **TUI 仪表盘**：系统状态的实时可视化
- **自动配置**：自动检测和配置 AI 工具

### 消息流

```
Leader                  AgentBus                  Worker
  │                        │                        │
  ├─ bus_send ────────────>│                        │
  │  (分配任务)            │                        │
  │                        │<─── bus_poll ──────────┤
  │                        │    (检查任务)          │
  │                        │                        │
  │                        │─── 返回任务 ────────>│
  │                        │                        │
  │<─── SSE 推送 ──────────│<─── bus_progress ─────┤
  │  (进度更新)            │    (报告进度)          │
  │                        │                        │
  │<─── SSE 推送 ──────────│<─── bus_report ────────┤
  │  (完成通知)            │    (报告结果)          │
```

## 文档

- 📖 [完整中文文档](README.zh-CN.md) - 中文完整指南
- 🚀 [自动配置指南](AUTO-CONFIG-GUIDE.md) - 自动工具设置
- 📨 [Leader 通知机制](LEADER-NOTIFICATION.md) - 实时通知系统
- 📦 [Skill 自动安装](SKILL-AUTO-INSTALL.md) - 自动技能部署
- 🔔 [SSE 推送指南](SSE-PUSH-GUIDE.md) - Server-Sent Events 实现
- 🛠️ [工具参考](TOOL-REFERENCE.md) - 完整 API 文档

## 示例

### 多智能体协作

```typescript
// Leader (Claude Code)
// 任务："构建用户认证系统"

1. Leader 分析需求
2. Leader 发现 worker：
   - Worker A (能力: ["backend", "node"])
   - Worker B (能力: ["frontend", "react"])
   - Worker C (能力: ["test", "e2e"])

3. Leader 分配任务：
   - Worker A: "实现 JWT 认证的 REST API"
   - Worker B: "构建登录/注册 UI 组件"
   - Worker C: "编写认证流程的 E2E 测试"

4. Worker 并行执行
5. Leader 通过 SSE 接收进度更新
6. Leader 汇总结果并报告给用户
```

### Python Worker 脚本

对于长时间运行的 worker，创建 Python 脚本进行持续轮询：

```python
#!/usr/bin/env python3
import time
import requests

AGENT_ID = "worker-001"
MCP_URL = "http://localhost:9800"

while True:
    # 轮询任务
    response = requests.post(f"{MCP_URL}/mcp", json={
        "method": "tools/call",
        "params": {"name": "bus_poll", "arguments": {"agentId": AGENT_ID}}
    })

    messages = response.json()["result"]["messages"]

    for task in messages:
        # 执行任务...
        result = execute_task(task)

        # 报告完成
        requests.post(f"{MCP_URL}/mcp", json={
            "method": "tools/call",
            "params": {
                "name": "bus_report",
                "arguments": {
                    "msgId": task["msgId"],
                    "result": result,
                    "exitCode": 0
                }
            }
        })

    time.sleep(5)
```

## 开发

### 构建

```bash
npm install
npm run build
```

### 测试

```bash
npm test
npm run test:watch
```

### 开发模式运行

```bash
npm run dev
```

## 使用场景

- **大规模重构**：Leader 拆分文件，worker 并行重构
- **全栈开发**：后端、前端和测试 worker 协作
- **代码审查**：多个审查者同时检查不同方面
- **文档生成**：每个模块一个智能体，并行生成文档
- **性能优化**：Worker 并发分析不同组件

## 贡献

欢迎贡献！请查看 [CONTRIBUTING.md](../CONTRIBUTING.md) 了解指南。

## 许可证

MIT License - 详见 [LICENSE](../LICENSE)。

## 致谢

灵感来自 CPU 总线架构和 Model Context Protocol (MCP)。
