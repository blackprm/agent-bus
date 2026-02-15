# AgentBus — 异构多智能体协同总线系统

> 让不同 AI CLI 工具（Claude Code、Codex CLI、Gemini CLI 等）像 CPU 总线上的设备一样协同工作。

---

## 目录

- [产品简介](#产品简介)
- [核心概念](#核心概念)
- [系统架构](#系统架构)
- [快速开始](#快速开始)
- [完整示例：从零搭建多智能体协作](#完整示例从零搭建多智能体协作)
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

![三总线架构概念图](images/concepts.png)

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

![中断信号参考](images/signals.png)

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

![系统架构图](images/architecture.png)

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

#### 方式一：交互式配置（推荐）

使用内置配置向导，自动完成 MCP 服务器配置：

```bash
node dist/bin/agent-bus-daemon.js setup
```

配置向导会：
- ✅ 自动检测 daemon 运行状态
- ✅ 引导您选择 AI CLI 工具（Claude Code、Codex CLI、Gemini、Cursor、Zed 等）
- ✅ 根据工具类型自动选择传输模式（HTTP/stdio）
- ✅ 备份现有配置文件
- ✅ 自动写入正确的 MCP 配置
- ✅ 提供后续步骤指引

**选项：**
- `--port <port>` — 指定 AgentBus 端口（默认 9800）
- `--stdio` — 强制使用 stdio 传输模式
- `--http` — 强制使用 HTTP 传输模式

#### 方式二：手动配置

如果您更喜欢手动配置，请在 AI CLI 工具的 MCP 配置中添加 AgentBus 服务器：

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

### 4. 开始协作

启动两个 AI CLI 终端窗口，分别以 leader 和 worker 角色注册并开始协作。详见下一节完整示例。

---

## 完整示例：从零搭建多智能体协作

> 本节以一个完整的 Happy Path 演示如何从空白环境出发，搭建 1 个 Leader + 2 个 Worker 的多智能体协作系统，完成一个"用户认证模块"开发任务。

### 前置条件

- Node.js >= 18
- 至少 2 个支持 MCP 协议的 AI CLI 工具已安装（以下以 Claude Code + Codex CLI 为例）
- 终端可以同时打开 4 个窗口/标签页

### 整体规划

```
┌────────────────────────────────────────────────────────────┐
│                        你的开发环境                          │
│                                                            │
│  终端窗口 1: AgentBus Daemon   (总线服务，始终运行)           │
│  终端窗口 2: Claude Code       (Leader — 规划、分发、汇总)    │
│  终端窗口 3: Codex CLI         (Worker A — 后端开发)         │
│  终端窗口 4: Claude Code #2    (Worker B — 测试编写)         │
└────────────────────────────────────────────────────────────┘
```

---

### 第一步：安装与启动 AgentBus

**终端窗口 1** — 启动总线守护进程：

```bash
# 克隆或进入 agent-bus 项目
cd /path/to/agent-bus

# 安装依赖并构建
npm install
npm run build

# 启动守护进程（默认端口 9800）
node dist/bin/agent-bus-daemon.js start
```

你会看到：

```
23:00:00 [info] Starting AgentBus daemon...
23:00:00 [info] AgentBus HTTP server listening on port 9800
```

验证服务已就绪：

```bash
# 另开一个临时终端
curl http://localhost:9800/health
```

返回：

```json
{"status":"ok","agents":0,"messages":0}
```

---

### 第二步：配置 AI CLI 工具

#### 配置 Claude Code（Leader + Worker B）

在你的项目目录下创建或编辑 `.claude/settings.local.json`：

```json
{
  "permissions": {
    "allow": []
  },
  "mcpServers": {
    "agent-bus": {
      "type": "streamable-http",
      "url": "http://localhost:9800/mcp"
    }
  }
}
```

或者在全局配置 `~/.claude.json` 中添加同样的 `mcpServers` 块。

#### 配置 Codex CLI（Worker A）

Codex CLI 使用 stdio 模式，在其配置文件中添加：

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

> **提示：** 如果你的 AI CLI 工具也支持 Streamable HTTP，直接用 `http://localhost:9800/mcp` 即可，不需要 stdio proxy。

---

### 第三步：启动 Leader（Claude Code 终端窗口 2）

**终端窗口 2** — 打开 Claude Code，给它以下指令：

```
你现在是一个 Leader Agent。请按以下步骤操作：

1. 调用 bus_register 注册自己：
   - name: "claude-leader"
   - role: "leader"
   - capabilities: ["planning", "review", "integration"]

2. 注册完成后，记住你的 agentId，后续所有操作都需要它。

3. 等我告诉你 worker 已就绪后，开始分配任务。
```

Claude Code 会调用 `bus_register` 工具：

```
→ 调用 bus_register(name="claude-leader", role="leader", capabilities=["planning","review","integration"])
← {"agentId": "claude-leader-0"}
```

Leader 注册成功，agentId 为 `claude-leader-0`。

---

### 第四步：启动 Worker A（Codex CLI 终端窗口 3）

**终端窗口 3** — 打开 Codex CLI，给它以下指令：

```
你现在是一个 Worker Agent，负责后端开发。请按以下步骤操作：

1. 调用 bus_register 注册自己：
   - name: "codex-backend"
   - role: "worker"
   - capabilities: ["code-gen", "backend", "database"]

2. 注册完成后，调用 bus_poll 查看是否有待处理任务。

3. 收到任务后：
   - 执行任务
   - 用 bus_progress 报告进度
   - 完成后用 bus_report 报告结果
   - 然后再次 bus_poll 获取下一个任务

4. 如果收到中断信号，立即停止当前任务并按信号类型响应。
```

Codex CLI 注册：

```
→ 调用 bus_register(name="codex-backend", role="worker", capabilities=["code-gen","backend","database"])
← {"agentId": "codex-backend-0"}

→ 调用 bus_poll(agentId="codex-backend-0")
← {"messages": [], "interrupts": []}
```

Worker A 注册成功，当前无待处理任务，进入等待状态。

---

### 第五步：启动 Worker B（Claude Code #2 终端窗口 4）

**终端窗口 4** — 再打开一个 Claude Code 终端，给它类似指令：

```
你现在是一个 Worker Agent，负责编写测试。请按以下步骤操作：

1. 调用 bus_register 注册：
   - name: "claude-tester"
   - role: "worker"
   - capabilities: ["test", "e2e-test", "unit-test"]

2. 然后调用 bus_poll 等待任务。收到任务后执行并报告。
```

```
→ 调用 bus_register(name="claude-tester", role="worker", capabilities=["test","e2e-test","unit-test"])
← {"agentId": "claude-tester-0"}

→ 调用 bus_poll(agentId="claude-tester-0")
← {"messages": [], "interrupts": []}
```

---

### 第六步：Leader 发现 Worker 并分配任务

现在回到 **终端窗口 2（Leader）**，告诉它：

```
两个 Worker 已经就绪。请执行以下操作：

1. 调用 bus_discover 查看所有可用的 agent
2. 我需要开发一个"用户认证模块"，包含：
   - 后端：REST API（注册、登录、JWT 验证）—— 分配给有 "backend" 能力的 worker
   - 测试：单元测试 + 集成测试 —— 分配给有 "test" 能力的 worker
3. 用 bus_send 分别给两个 worker 发送任务
```

Leader 执行操作：

```
→ 调用 bus_discover()
← [
    {"agentId":"claude-leader-0", "role":"leader", "capabilities":["planning","review","integration"], "status":"idle"},
    {"agentId":"codex-backend-0", "role":"worker", "capabilities":["code-gen","backend","database"], "status":"idle"},
    {"agentId":"claude-tester-0", "role":"worker", "capabilities":["test","e2e-test","unit-test"], "status":"idle"}
  ]
```

Leader 发现了两个 idle 状态的 worker，开始分配任务：

```
→ 调用 bus_send(
    from="claude-leader-0",
    to="codex-backend-0",
    action="implement-auth-api",
    body="请实现用户认证模块的后端 REST API：\n\n1. POST /api/auth/register - 用户注册（邮箱+密码，bcrypt 加密）\n2. POST /api/auth/login - 用户登录（返回 JWT token）\n3. GET /api/auth/me - 获取当前用户信息（需要 JWT 验证中间件）\n\n技术栈：Express + TypeScript + jsonwebtoken + bcrypt\n请创建 src/auth/ 目录存放代码。",
    priority=5
  )
← {"msgId": "msg-20260214-230100-001-0012"}

→ 调用 bus_send(
    from="claude-leader-0",
    to="claude-tester-0",
    action="write-auth-tests",
    body="请为用户认证模块编写测试：\n\n1. 单元测试：密码加密、JWT 生成/验证\n2. 集成测试：注册→登录→获取用户信息的完整流程\n\n技术栈：vitest + supertest\n请创建 test/auth/ 目录存放测试代码。\n\n注意：后端 API 由另一个 worker 并行开发中，请先写好测试框架和 mock，后续可以对接真实 API。",
    priority=5
  )
← {"msgId": "msg-20260214-230100-001-0013"}
```

---

### 第七步：Worker 接收任务并执行

#### Worker A（Codex CLI）自动或手动 poll：

```
→ 调用 bus_poll(agentId="codex-backend-0")
← {
    "messages": [{
      "msgId": "msg-20260214-230100-001-0012",
      "from": "claude-leader-0",
      "payload": {
        "action": "implement-auth-api",
        "body": "请实现用户认证模块的后端 REST API：..."
      },
      "priority": 5,
      "status": "delivered"
    }],
    "interrupts": []
  }
```

Worker A 开始执行任务，期间报告进度：

```
→ 调用 bus_progress(msgId="msg-...-0012", percent=30, log="已创建 src/auth/ 目录结构和路由框架")
← {"ack": true}

→ 调用 bus_progress(msgId="msg-...-0012", percent=60, log="register 和 login 接口实现完成，正在实现 JWT 中间件")
← {"ack": true}

→ 调用 bus_progress(msgId="msg-...-0012", percent=90, log="所有接口实现完成，正在做基础测试")
← {"ack": true}
```

Worker A 完成任务，报告结果：

```
→ 调用 bus_report(
    msgId="msg-...-0012",
    result="用户认证 REST API 实现完成。\n- POST /api/auth/register：bcrypt 加密密码，校验邮箱唯一性\n- POST /api/auth/login：验证密码，返回 JWT（有效期 24h）\n- GET /api/auth/me：JWT 中间件验证 + 返回用户信息\n- 错误处理：统一 JSON 错误响应",
    exitCode=0,
    changedFiles=["src/auth/router.ts", "src/auth/middleware.ts", "src/auth/hash.ts", "src/auth/types.ts"]
  )
← {"ack": true}
```

#### Worker B（Claude Code #2）同时在并行执行：

```
→ 调用 bus_poll(agentId="claude-tester-0")
← {
    "messages": [{
      "msgId": "msg-20260214-230100-001-0013",
      "from": "claude-leader-0",
      "payload": {
        "action": "write-auth-tests",
        "body": "请为用户认证模块编写测试：..."
      }
    }],
    "interrupts": []
  }

... Worker B 执行测试编写 ...

→ 调用 bus_report(
    msgId="msg-...-0013",
    result="认证模块测试编写完成。\n- 单元测试 6 个：bcrypt hash/verify, JWT sign/verify/expire, 邮箱校验\n- 集成测试 4 个：注册成功/重复注册/登录/获取用户信息\n- 使用 supertest mock HTTP 请求",
    exitCode=0,
    changedFiles=["test/auth/hash.test.ts", "test/auth/jwt.test.ts", "test/auth/integration.test.ts"]
  )
← {"ack": true}
```

---

### 第八步：Leader 汇总结果

回到 **终端窗口 2（Leader）**，告诉它检查任务完成情况：

```
请检查之前分配的两个任务是否都已完成，然后汇总结果。
```

Leader 查询消息状态：

```
→ 调用 bus_poll(agentId="claude-leader-0")
← {"messages": [], "interrupts": []}

Leader 内部判断：两个 bus_send 的 msgId 都已 completed。
```

Leader 输出汇总报告：

```
## 用户认证模块 — 开发完成报告

### 后端 API（codex-backend-0 完成）
- POST /api/auth/register — 用户注册，bcrypt 密码加密
- POST /api/auth/login — 用户登录，JWT token 返回
- GET /api/auth/me — JWT 验证中间件 + 用户信息
- 修改文件：src/auth/router.ts, middleware.ts, hash.ts, types.ts

### 测试（claude-tester-0 完成）
- 6 个单元测试 + 4 个集成测试
- 修改文件：test/auth/hash.test.ts, jwt.test.ts, integration.test.ts

### 下一步
- 运行测试套件验证通过
- 代码审查
- 合并到主分支
```

---

### 第九步（可选）：Leader 发现问题，中断 Worker

假设 Leader 在审查时发现问题，需要 Worker A 紧急修改：

```
→ 调用 bus_send(
    from="claude-leader-0",
    to="codex-backend-0",
    action="fix-security-issue",
    body="发现安全问题：JWT secret 硬编码在代码中。请改为从环境变量 JWT_SECRET 读取，并在缺失时抛出启动错误。",
    priority=8
  )
← {"msgId": "msg-...-0014"}
```

如果 Worker A 正在执行其他低优先级任务，Leader 可以发送中断：

```
→ 调用 bus_interrupt(
    from="claude-leader-0",
    target="codex-backend-0",
    signal="PREEMPT",
    reason="安全修复优先级更高，请先处理 fix-security-issue"
  )
← {"irqId": "irq-...-0003"}
```

Worker A 在下次 `bus_poll` 时会同时收到中断信号和新任务，自动切换到高优先级工作。

---

### 第十步：关闭与清理

所有任务完成后：

1. 各 AI CLI 终端可以正常关闭（agent 会在 60 秒后自动标记为 offline）
2. 在终端窗口 1 按 `Ctrl+C` 停止 AgentBus daemon

---

### 完整时间线一览

```
时间       终端窗口 1        终端窗口 2           终端窗口 3          终端窗口 4
           (Daemon)         (Leader)            (Worker A)         (Worker B)
─────────────────────────────────────────────────────────────────────────────
T+0s       启动 daemon
T+10s                       bus_register ──►
                            agentId: claude-leader-0
T+20s                                           bus_register ──►
                                                agentId: codex-backend-0
T+25s                                                              bus_register ──►
                                                                   agentId: claude-tester-0
T+30s                       bus_discover ──►
                            发现 2 个 worker
T+35s                       bus_send ──► Worker A: "实现 auth API"
                            bus_send ──► Worker B: "编写 auth 测试"
T+40s                                           bus_poll
                                                收到: implement-auth-api
T+42s                                                              bus_poll
                                                                   收到: write-auth-tests
T+60s                                           bus_progress(30%)
T+90s                                           bus_progress(60%)
T+100s                                                             bus_report ──►
                                                                   测试编写完成 ✓
T+120s                                          bus_progress(90%)
T+140s                                          bus_report ──►
                                                API 实现完成 ✓
T+150s                      汇总两个 worker 结果
                            输出完成报告
T+160s                      bus_send ──► Worker A: "修复 JWT 硬编码"
T+180s                                          bus_poll
                                                收到: fix-security-issue
T+200s                                          bus_report ──►
                                                安全修复完成 ✓
T+210s                      全部完成 🎉
─────────────────────────────────────────────────────────────────────────────
```

---

### 常见问题排查

| 症状 | 原因 | 解决方案 |
|------|------|---------|
| `bus_register` 报错 "连接失败" | Daemon 未启动或端口不对 | 确认 `curl localhost:9800/health` 正常返回 |
| `bus_poll` 始终返回空 | Leader 还没 `bus_send`，或 `to` 的 agentId 写错了 | 用 `bus_discover` 确认 agentId |
| Worker 收不到中断 | Worker 没有再次调用 `bus_poll` | 中断通过 poll 投递，Worker 需要定期 poll |
| Agent 状态变成 offline | 超过 60 秒没有任何操作 | Worker 应定期调用 `bus_heartbeat` 或 `bus_poll`（poll 自动刷新心跳） |
| 消息状态变成 expired | 超过 TTL（默认 5 分钟）没被 poll 消费 | 确保 Worker 在线并定期 poll |

---

## CLI 命令参考

```
agent-bus <command> [options]
```

| 命令 | 说明 | 选项 |
|------|------|------|
| `start` | 启动 AgentBus 守护进程 | `-p, --port <port>` 端口号（默认 9800） |
| `setup` | 交互式配置向导 — 引导您完成 MCP 服务器配置 | `-p, --port <port>` 端口号<br/>`--stdio` 强制 stdio 模式<br/>`--http` 强制 HTTP 模式 |
| `dashboard` | 打开 TUI 仪表盘 | `-p, --port <port>` 连接端口 |
| `status` | 查看总线状态 | （待实现） |
| `agents` | 列出已注册 agent | （待实现） |
| `stop` | 停止守护进程 | （待实现） |
| `--version` | 显示版本号 | |
| `--help` | 显示帮助信息 | |

### `setup` 命令详解

交互式配置向导会引导您完成 AgentBus MCP 服务器的配置，无需手动编辑配置文件。

**使用示例：**

```bash
# 基本用法
node dist/bin/agent-bus-daemon.js setup

# 指定端口
node dist/bin/agent-bus-daemon.js setup --port 8080

# 强制使用 stdio 模式（适合 Codex CLI、Zed）
node dist/bin/agent-bus-daemon.js setup --stdio

# 强制使用 HTTP 模式（适合 Claude Code、Gemini）
node dist/bin/agent-bus-daemon.js setup --http
```

**配置流程：**

1. **检测 daemon 状态** — 自动检测 AgentBus 是否运行
2. **选择 AI CLI 工具** — 从支持的工具列表中选择：
   - Claude Code（推荐用于 Leader）
   - Codex CLI（适合 Worker）
   - Gemini CLI
   - Cursor Editor
   - Zed Editor
   - 自定义配置（手动指定路径）
3. **确认配置路径** — 显示将要修改的配置文件路径
4. **备份现有配置** — 可选择备份现有配置（推荐）
5. **生成配置** — 根据工具类型自动生成 HTTP 或 stdio 配置
6. **写入配置文件** — 确认后自动写入配置
7. **后续步骤提示** — 显示重启 AI CLI 等后续操作指引

**支持的传输模式：**

| AI CLI 工具 | 默认传输模式 | 配置路径 |
|------------|------------|---------|
| Claude Code | `streamable-http` | `~/.claude/settings.local.json` |
| Codex CLI | `stdio` | `~/.codex/mcp.json` |
| Gemini CLI | `streamable-http` | `~/.gemini/config.json` |
| Cursor | `streamable-http` | `~/.cursor/mcp.json` |
| Zed | `stdio` | `~/.config/zed/mcp.json` |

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

![基本协作流程](images/flow-basic.png)

### 高级流程：中断与抢占

![中断与抢占流程](images/flow-interrupt.png)

---

## TUI 仪表盘

启动仪表盘：

```bash
node dist/bin/agent-bus-daemon.js dashboard
```

### 界面布局

![TUI 仪表盘](images/tui-dashboard.png)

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
