# AgentBus — 异构多智能体协同总线系统

> 让不同 AI CLI 工具（Claude Code、Codex CLI、Gemini CLI 等）像 CPU 总线上的设备一样协同工作。

---

## 目录

- [产品简介](#产品简介)
- [核心概念](#核心概念)
- [系统架构](#系统架构)
- [快速开始](#快速开始)
- [CLI 命令参考](#cli-命令参考)
- [MCP 工具参考](#mcp-工具参考)
- [协作流程详解](#协作流程详解)
- [TUI 仪表盘](#tui-仪表盘)
- [配置参考](#配置参考)
- [Worker 协议规范](#worker-协议规范)
- [典型使用场景](#典型使用场景)
- [FAQ](#faq)

---

## 产品简介

### 它是什么？

AgentBus 是一个终端 CLI 工具，基于 MCP（Model Context Protocol）协议实现了一套**总线式多智能体协同架构**。它允许你将多个异构 AI 智能体（如 Claude Code、OpenAI Codex CLI、Google Gemini CLI 等）连接到同一条"总线"上，由一个 leader 智能体统一调度，多个 worker 智能体并行执行任务。

### 为什么需要它？

| 痛点 | AgentBus 的解决方案 |
|------|-------------------|
| 不同 AI CLI 工具各自独立，无法协作 | 通过 MCP 协议统一接入，零侵入集成 |
| 单个智能体处理复杂任务效率低 | leader 拆分任务，多 worker 并行执行 |
| 缺乏任务中断、取消等控制机制 | 完整的中断信号系统（INT/SUSPEND/RESUME/PREEMPT/TRAP） |
| 无法实时观察多智能体协作状态 | TUI 仪表盘实时显示 agent、消息队列、事件日志 |

### 设计灵感

整个系统的设计灵感来自 **CPU 总线架构**：

```
┌─────────────────────────────────────────────────────┐
│                    AgentBus Daemon                    │
│                                                       │
│  ┌──────────────┐  ┌──────────────┐  ┌─────────────┐ │
│  │  地址总线     │  │  数据总线     │  │  控制总线    │ │
│  │ AgentRegistry │  │ MessageQueue │  │IRQController│ │
│  │              │  │              │  │             │ │
│  │ • 注册/注销   │  │ • 任务分发    │  │ • 中断信号   │ │
│  │ • 服务发现    │  │ • 结果收集    │  │ • 挂起/恢复  │ │
│  │ • 心跳检测    │  │ • 优先级排序  │  │ • 抢占调度   │ │
│  └──────────────┘  └──────────────┘  └─────────────┘ │
│                                                       │
│  ┌────────────────────┐  ┌──────────────────────┐    │
│  │ Streamable HTTP     │  │ stdio Proxy          │    │
│  │ (Claude/Gemini CLI) │  │ (Codex/Zed CLI)      │    │
│  └────────────────────┘  └──────────────────────┘    │
└─────────────────────────────────────────────────────┘
        ▲               ▲               ▲
        │               │               │
   Claude Code     Codex CLI      Gemini CLI
   (leader)        (worker)       (worker)
```

---

## 核心概念

### Agent（智能体）

连接到总线上的每一个 AI CLI 实例就是一个 Agent。每个 Agent 具有以下属性：

| 属性 | 说明 | 取值 |
|------|------|------|
| `agentId` | 唯一标识符 | 自动生成，如 `claude-0`、`codex-1` |
| `name` | 名称前缀 | 由注册时指定 |
| `role` | 角色 | `leader`（规划调度）/ `worker`（执行任务） |
| `type` | 类型 | `ai-cli` / `script` / `http-service` |
| `transport` | 传输方式 | `streamable-http` / `stdio` |
| `capabilities` | 能力列表 | 如 `["code-gen", "review", "test-run"]` |
| `status` | 状态 | `idle` / `busy` / `suspended` / `offline` |

### Message（消息）

Agent 之间通过消息队列通信。每条消息包含：

| 字段 | 说明 |
|------|------|
| `msgId` | 唯一消息标识 |
| `from` / `to` | 发送方/接收方 agentId |
| `action` | 动作类型（如 `execute-task`、`review-code`） |
| `body` | 任务描述或消息内容 |
| `priority` | 优先级 0-9，9 最高，默认 5 |
| `status` | `queued` → `delivered` → `completed` / `expired` / `cancelled` |
| `ttl` | 生存时间（毫秒），默认 5 分钟 |

### Interrupt（中断信号）

控制总线提供 5 种中断信号：

| 信号 | 含义 | 典型场景 |
|------|------|---------|
| `INT` | 取消任务 | leader 发现需求变更，取消 worker 当前任务 |
| `SUSPEND` | 暂停执行 | 需要 worker 暂停当前工作 |
| `RESUME` | 恢复执行 | 告知 worker 继续之前被暂停的工作 |
| `PREEMPT` | 抢占调度 | 有更高优先级任务需要立即处理 |
| `TRAP` | 错误上报 | worker 遇到无法解决的错误，通知 leader |

### Response Piggybacking（响应搭载）

这是 AgentBus 的一项关键创新。对于 stdio 模式的 Agent，由于无法主动推送消息，系统在每次工具调用的响应中附带待处理任务和中断的摘要信息：

```json
{
  "_bus": {
    "pending_tasks": 2,
    "pending_interrupts": 1,
    "next": {
      "msgId": "msg-...",
      "from": "claude-0",
      "action": "review-code",
      "preview": "Review the login API implementation..."
    },
    "interrupt": {
      "irqId": "irq-...",
      "signal": "PREEMPT",
      "reason": "Critical bug fix needed"
    }
  }
}
```

---

## 系统架构

```
                    ┌─────────────────────┐
                    │  agent-bus daemon    │
                    │  (单进程, 内存状态)   │
                    │                     │
                    │  ┌───────────────┐  │
                    │  │  BusEngine    │  │
                    │  │  ┌─Registry─┐ │  │
                    │  │  ├─Queue────┤ │  │
                    │  │  └─IRQ──────┘ │  │
                    │  └───────────────┘  │
                    │         │           │
                    │    MCP Server       │
                    │    (8 tools)        │
                    │         │           │
              ┌─────┴─────┐  │  ┌────────┴───────┐
              │ HTTP :9800 │  │  │ stdio proxy    │
              │ /mcp       │  │  │ stdin/stdout   │
              └─────┬──────┘  │  └────────┬───────┘
                    │         │           │
    ┌───────────────┤     ┌───┴───┐       │
    │               │     │  TUI  │       │
    │               │     │ (UDS) │       │
    ▼               ▼     └───────┘       ▼
Claude Code    Gemini CLI             Codex CLI
(Streamable    (Streamable            (stdio)
 HTTP)          HTTP)
```

### 组件说明

| 组件 | 职责 |
|------|------|
| **BusEngine** | 核心引擎，组合三大总线，发出事件通知 |
| **AgentRegistry** | 地址总线 — agent 注册、注销、服务发现、心跳管理 |
| **MessageQueue** | 数据总线 — 消息入队、投递、完成、优先级排序、TTL 过期 |
| **IRQController** | 控制总线 — 中断信号发送、轮询、消费 |
| **HTTP Server** | Streamable HTTP 传输层，支持 Claude Code / Gemini CLI 等 |
| **stdio Proxy** | stdin/stdout 传输层，支持 Codex CLI / Zed 等 |
| **TUI Dashboard** | 终端仪表盘，实时显示系统状态 |

---

## 快速开始

### 1. 安装与构建

```bash
cd agent-bus
npm install
npm run build
```

### 2. 启动 AgentBus 守护进程

```bash
# 默认端口 9800
node dist/bin/agent-bus-daemon.js start

# 自定义端口
node dist/bin/agent-bus-daemon.js start --port 8080
```

验证服务状态：

```bash
curl http://localhost:9800/health
# → {"status":"ok","agents":0,"messages":0}
```

### 3. 配置 AI CLI 连接

在你的 AI CLI 工具的 MCP 配置中添加 AgentBus 服务器：

**Claude Code（~/.claude.json 或项目 .claude/settings.local.json）：**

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

**Codex CLI 等 stdio 模式工具：**

```json
{
  "mcpServers": {
    "agent-bus": {
      "command": "node",
      "args": ["/path/to/agent-bus/dist/bin/agent-bus-proxy.js"]
    }
  }
}
```

或使用 setup 命令查看配置说明：

```bash
node dist/bin/agent-bus-daemon.js setup claude
```

### 4. 开始协作

启动两个 AI CLI 终端窗口，分别以 leader 和 worker 角色注册并开始协作。

---

## CLI 命令参考

```
agent-bus <command> [options]
```

| 命令 | 说明 | 选项 |
|------|------|------|
| `start` | 启动 AgentBus 守护进程 | `-p, --port <port>` 端口号（默认 9800） |
| `dashboard` | 打开 TUI 仪表盘 | `-p, --port <port>` 连接端口 |
| `setup <provider>` | 生成 AI CLI 的 MCP 配置 | `-p, --port <port>` 端口号 |
| `status` | 查看总线状态 | （待实现） |
| `agents` | 列出已注册 agent | （待实现） |
| `stop` | 停止守护进程 | （待实现） |
| `--version` | 显示版本号 | |
| `--help` | 显示帮助信息 | |

---

## MCP 工具参考

AgentBus 通过 MCP 协议暴露 8 个工具，AI 智能体可直接调用。

### 地址总线工具

#### `bus_register` — 注册智能体

> 接入总线的第一步。必须先注册才能使用其他工具。

| 参数 | 类型 | 必填 | 说明 |
|------|------|------|------|
| `name` | string | 是 | 智能体名称，如 `claude-leader`、`codex-backend` |
| `role` | `"leader"` \| `"worker"` | 是 | leader 负责规划调度，worker 执行任务 |
| `capabilities` | string[] | 是 | 能力列表，如 `["code-gen", "review"]` |

**返回值：**

```json
{ "agentId": "claude-leader-0" }
```

#### `bus_discover` — 发现智能体

> 查找总线上的其他 agent，可按能力过滤。

| 参数 | 类型 | 必填 | 说明 |
|------|------|------|------|
| `capability` | string | 否 | 按能力过滤，如 `"code-gen"` |

**返回值：** AgentDescriptor 数组

#### `bus_heartbeat` — 心跳保活

> 定期调用以维持注册状态，超过 60 秒未心跳将被标记为 offline。

| 参数 | 类型 | 必填 | 说明 |
|------|------|------|------|
| `agentId` | string | 是 | 你的 agentId |

**返回值：**

```json
{ "ack": true, "timestamp": 1707950399000 }
```

---

### 数据总线工具

#### `bus_send` — 发送任务

> 向指定 agent 发送任务或消息。

| 参数 | 类型 | 必填 | 说明 |
|------|------|------|------|
| `from` | string | 是 | 发送方 agentId |
| `to` | string | 是 | 接收方 agentId |
| `action` | string | 是 | 动作类型，如 `"execute-task"`、`"review-code"` |
| `body` | string | 是 | 任务描述或消息内容 |
| `priority` | number (0-9) | 否 | 优先级，默认 5，9 最高 |

**返回值：**

```json
{ "msgId": "msg-20260214-235959-123-0001" }
```

#### `bus_poll` — 轮询任务

> 获取分配给自己的待处理任务和中断信号。

| 参数 | 类型 | 必填 | 说明 |
|------|------|------|------|
| `agentId` | string | 是 | 你的 agentId |

**返回值：**

```json
{
  "messages": [
    {
      "msgId": "msg-...",
      "type": "task",
      "from": "claude-0",
      "to": "codex-0",
      "priority": 5,
      "payload": {
        "action": "execute-task",
        "body": "Implement login API",
        "format": "text"
      },
      "status": "delivered"
    }
  ],
  "interrupts": []
}
```

#### `bus_report` — 报告结果

> 任务完成后向总线报告结果。

| 参数 | 类型 | 必填 | 说明 |
|------|------|------|------|
| `msgId` | string | 是 | 对应的任务消息 ID |
| `result` | string | 是 | 结果摘要 |
| `exitCode` | number | 是 | 0=成功, 非0=失败, 130=被中断 |
| `changedFiles` | string[] | 否 | 修改的文件列表 |

**返回值：**

```json
{ "ack": true }
```

#### `bus_progress` — 报告进度

> 任务执行过程中报告进度。

| 参数 | 类型 | 必填 | 说明 |
|------|------|------|------|
| `msgId` | string | 是 | 任务消息 ID |
| `percent` | number (0-100) | 是 | 完成百分比 |
| `log` | string | 是 | 进度日志 |

**返回值：**

```json
{ "ack": true }
```

---

### 控制总线工具

#### `bus_interrupt` — 发送中断

> 向目标 agent 发送中断信号。

| 参数 | 类型 | 必填 | 说明 |
|------|------|------|------|
| `from` | string | 是 | 发送方 agentId |
| `target` | string | 是 | 目标 agentId |
| `signal` | `"INT"` \| `"SUSPEND"` \| `"RESUME"` \| `"PREEMPT"` \| `"TRAP"` | 是 | 信号类型 |
| `reason` | string | 是 | 中断原因 |
| `relatedMsgId` | string | 否 | 关联的任务消息 ID |

**返回值：**

```json
{ "irqId": "irq-20260214-235959-123-0005" }
```

---

## 协作流程详解

### 基本流程：任务分发与执行

```
 Leader (Claude Code)                    Worker (Codex CLI)
       │                                        │
  1.   │── bus_register(leader) ──────────►      │
       │                                        │
       │      ◄────── bus_register(worker) ──── │  2.
       │                                        │
  3.   │── bus_discover("code-gen") ─────►      │
       │      ◄── [codex-0: code-gen] ──       │
       │                                        │
  4.   │── bus_send(to: codex-0) ────────►      │
       │      "实现登录 API"                     │
       │                                        │
       │                              5. bus_poll │
       │                              ◄── 收到任务 │
       │                                        │
       │                              6. 执行任务  │
       │                                        │
       │      ◄── bus_progress(50%) ──────────── │  7.
       │                                        │
       │      ◄── bus_report(result) ──────────  │  8.
       │                                        │
  9.   │  收到完成通知                            │
       ▼                                        ▼
```

### 高级流程：中断与抢占

```
 Leader                    Worker A                  Worker B
   │                          │                          │
   │── send(task1, pri=5) ──► │                          │
   │                          │── 执行中...               │
   │                          │                          │
   │  [发现紧急 bug]           │                          │
   │                          │                          │
   │── interrupt(INT) ──────► │                          │
   │── send(hotfix, pri=9) ──►│                          │
   │                          │                          │
   │                          │── poll() 收到中断          │
   │                          │── report(exitCode=130)    │
   │                          │── poll() 收到新任务        │
   │                          │── 执行 hotfix...          │
   │                          │                          │
   │── send(task1, to: B) ───────────────────────────── ►│
   │                          │                          │── 执行 task1
   │                          │                          │
   │      ◄── report(hotfix done) ──────────────────────│
   │      ◄──────────────────────── report(task1 done) ──│
```

### Worker 错误处理流程

```
 Leader                    Worker
   │                          │
   │── send(task) ───────────►│
   │                          │── 执行中...
   │                          │── 遇到错误！
   │                          │
   │  ◄── interrupt(TRAP) ────│  "Build failed: missing bcrypt"
   │                          │
   │── poll() 收到 TRAP        │
   │── 分析错误，决定方案       │
   │── send(fix-task) ───────►│  "npm install bcrypt 然后重试"
   │                          │
   │                          │── 执行修复任务
   │      ◄── report(done) ───│
```

---

## TUI 仪表盘

启动仪表盘：

```bash
node dist/bin/agent-bus-daemon.js dashboard
```

### 界面布局

```
┌─ AgentBus Dashboard — Heterogeneous Multi-Agent Collaboration System ─┐
│                                                                        │
├─ Agents (Address Bus) ─────────────────────────────────────────────────┤
│ ID                     Role     Status     Transport        Capabilities│
│ claude-0               leader   idle       streamable-http  planning    │
│ codex-0                worker   busy       stdio            code-gen    │
│ gemini-0               worker   idle       streamable-http  review      │
├─ Message Queue (Data Bus) ─────────────────────────────────────────────┤
│ MsgID                  From            To              Action     Pri St│
│ msg-20260214-...       claude-0        codex-0         exec-task  5  delivered│
│ msg-20260214-...       claude-0        gemini-0        review     3  queued   │
├─ Event Log (Control Bus) ──────────────────────────────────────────────┤
│ 23:14:01 agent_registered {"agentId":"claude-0"}                       │
│ 23:14:02 agent_registered {"agentId":"codex-0"}                        │
│ 23:14:03 message_queued {"msgId":"msg-...","from":"claude-0"}          │
│ 23:14:05 interrupt_sent {"signal":"INT","target":"codex-0"}            │
├────────────────────────────────────────────────────────────────────────┤
│ Tab:Switch Panel | i:Interrupt | s:Suspend | r:Resume | d:Deregister | q:Quit │
└────────────────────────────────────────────────────────────────────────┘
```

### 键盘快捷键

| 按键 | 功能 |
|------|------|
| `Tab` | 在三个面板之间切换焦点 |
| `q` / `Ctrl+C` | 退出仪表盘 |
| `i` | 向选中的 agent 发送 INT 中断 |
| `s` | 暂停选中的 agent（SUSPEND） |
| `r` | 恢复选中的 agent（RESUME） |
| `d` | 注销选中的 agent |

### 状态颜色说明

**Agent 状态：**
- 🟢 绿色 — `idle`（空闲）
- 🟡 黄色 — `busy`（忙碌）
- 🔴 红色 — `offline`（离线）
- 🟣 品红 — `suspended`（已暂停）

**消息状态：**
- 🔵 青色 — `queued`（排队中）
- 🟡 黄色 — `delivered`（已投递）
- 🟢 绿色 — `completed`（已完成）
- 🔴 红色 — `expired` / `cancelled`（已过期/已取消）

---

## 配置参考

### 环境变量

| 变量 | 说明 | 默认值 |
|------|------|--------|
| `AGENT_BUS_PORT` | HTTP 服务端口 | `9800` |
| `AGENT_BUS_SOCK` | Unix Domain Socket 路径 | `/tmp/agent-bus.sock` |
| `LOG_LEVEL` | 日志级别 | `info` |

### 内部默认配置

| 配置项 | 值 | 说明 |
|--------|-----|------|
| `heartbeatIntervalMs` | 30,000 ms | 心跳检测扫描间隔 |
| `heartbeatTimeoutMs` | 60,000 ms | 心跳超时阈值（超过则标记 offline） |
| `defaultTtlMs` | 300,000 ms | 消息默认生存时间（5 分钟） |

### HTTP 端点

| 端点 | 方法 | 说明 |
|------|------|------|
| `/mcp` | POST | MCP Streamable HTTP 请求入口 |
| `/mcp` | GET | MCP SSE 响应流（需 session-id） |
| `/mcp` | DELETE | 关闭 MCP 会话 |
| `/health` | GET | 健康检查，返回 agent/消息计数 |

---

## Worker 协议规范

每个 worker agent 应遵循以下协议（可将 `skills/agent-bus-worker.md` 注入到 agent 的 system prompt 中）：

### 启动阶段

1. 调用 `bus_register`，传入名称、角色（`worker`）、能力列表
2. 调用 `bus_poll` 检查是否有待处理任务

### 工作循环

```
while (true) {
  result = bus_poll(agentId)

  if (result.interrupts.length > 0) {
    handleInterrupts(result.interrupts)
  }

  for (task of result.messages) {
    executeTask(task)
    bus_progress(task.msgId, percent, log)    // 周期性报告
    bus_report(task.msgId, result, exitCode)  // 最终报告
  }
}
```

### 中断处理规则

| 收到信号 | Worker 应执行的操作 |
|----------|-------------------|
| `INT` | 立即停止当前任务，调用 `bus_report(exitCode=130)` |
| `SUSPEND` | 暂停工作，定期 `bus_poll` 等待 `RESUME` |
| `RESUME` | 恢复之前暂停的工作 |
| `PREEMPT` | 保存当前状态，切换到更高优先级任务 |
| 遇到无法解决的错误 | 调用 `bus_interrupt(signal="TRAP")` 通知 leader |

---

## 典型使用场景

### 场景一：全栈项目开发

```
Leader (Claude Code):
  "我需要开发一个用户认证系统"

  ├── Worker A (Codex CLI, capabilities: ["backend"]):
  │     "实现 REST API，使用 bcrypt 加密密码"
  │
  ├── Worker B (Gemini CLI, capabilities: ["frontend"]):
  │     "实现登录/注册页面，使用 React"
  │
  └── Worker C (Claude Code #2, capabilities: ["test"]):
        "编写端到端测试用例"

  Leader 汇总所有 worker 的结果，检查一致性，合并代码。
```

### 场景二：代码审查流水线

```
Leader (Claude Code):
  收到 PR #42 需要审查

  ├── Worker A (capabilities: ["security-review"]):
  │     "检查安全漏洞（SQL 注入、XSS 等）"
  │
  ├── Worker B (capabilities: ["perf-review"]):
  │     "分析性能问题"
  │
  └── Worker C (capabilities: ["style-review"]):
        "检查代码风格和最佳实践"

  Leader 汇总三个维度的审查结果，生成综合评审报告。
```

### 场景三：紧急 Bug 修复（抢占调度）

```
Leader 分配了日常重构任务给 Worker A（priority=3）

突然发现生产环境 bug：
  1. Leader → Worker A: bus_interrupt(signal=INT, reason="生产 bug")
  2. Leader → Worker A: bus_send(action="hotfix", priority=9)
  3. Worker A 停止重构，立即处理 hotfix
  4. Worker A 完成 hotfix，报告结果
  5. Leader 重新分配重构任务
```

---

## FAQ

### Q: AgentBus 支持哪些 AI CLI 工具？

通过双传输模式，AgentBus 理论上支持所有支持 MCP 协议的 AI CLI 工具：

| 工具 | 传输模式 | 连接方式 |
|------|---------|---------|
| Claude Code | Streamable HTTP | 直接连接 daemon HTTP 端点 |
| Gemini CLI | Streamable HTTP | 直接连接 daemon HTTP 端点 |
| Cursor IDE | Streamable HTTP | 直接连接 daemon HTTP 端点 |
| Codex CLI | stdio | 通过 agent-bus-proxy 进程 |
| Zed Editor | stdio | 通过 agent-bus-proxy 进程 |

### Q: 多个 worker 可以并行执行任务吗？

是的。Leader 可以同时向多个 worker 发送任务，每个 worker 独立 `bus_poll` 获取自己的任务并并行执行。

### Q: 如果 worker 突然断开怎么办？

AgentBus 的心跳机制会在 60 秒内检测到 worker 离线，自动将其状态标记为 `offline`。Leader 通过 `bus_discover` 可以发现哪些 agent 仍然在线，并将未完成的任务重新分配。

### Q: 消息会丢失吗？

当前版本消息存储在内存中，如果 daemon 进程重启，状态会丢失。每条消息有 TTL（默认 5 分钟），超时未投递会被标记为 `expired`。

### Q: 如何扩展自定义工具？

在 `src/tools/` 目录下创建新的工具定义文件，使用 `server.tool()` API 注册，然后在 `register-tools.ts` 中引入即可。

---

## 项目结构

```
agent-bus/
├── bin/                          # CLI 入口
│   ├── agent-bus-daemon.ts       # 守护进程（start/dashboard/setup）
│   └── agent-bus-proxy.ts        # stdio 代理进程
├── src/
│   ├── core/                     # 核心引擎
│   │   ├── types.ts              # 类型定义
│   │   ├── registry.ts           # 地址总线 — 智能体注册表
│   │   ├── queue.ts              # 数据总线 — 消息队列
│   │   ├── irq.ts                # 控制总线 — 中断控制器
│   │   └── engine.ts             # 总线引擎（组合以上三者）
│   ├── tools/                    # MCP 工具定义
│   │   ├── address-tools.ts      # bus_register, bus_discover, bus_heartbeat
│   │   ├── data-tools.ts         # bus_send, bus_poll, bus_report, bus_progress
│   │   ├── control-tools.ts      # bus_interrupt
│   │   └── register-tools.ts     # 工具注册入口
│   ├── transport/                # 传输层
│   │   ├── http-server.ts        # Streamable HTTP 服务器
│   │   ├── stdio-proxy.ts        # stdio 代理
│   │   └── uds-client.ts         # Unix Domain Socket 客户端
│   ├── tui/                      # 终端界面
│   │   ├── app.ts                # TUI 主程序
│   │   ├── event-stream.ts       # 事件流订阅
│   │   └── panels/               # 面板组件
│   └── utils/                    # 工具库
│       ├── config.ts             # 配置管理
│       ├── logger.ts             # 日志
│       └── id-gen.ts             # ID 生成器
├── test/                         # 测试
│   ├── core/                     # 单元测试（30 个）
│   ├── transport/                # 传输层测试（1 个）
│   └── integration/              # 集成测试（5 个）
├── skills/                       # AI Agent 技能文件
│   └── agent-bus-worker.md       # Worker 协议
├── package.json
├── tsconfig.json
└── vitest.config.ts
```

---

**版本：** 0.1.0
**协议：** ISC
**技术栈：** TypeScript · Node.js · MCP SDK · Express · blessed · vitest
