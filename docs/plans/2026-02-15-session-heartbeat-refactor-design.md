# AgentBus 统一会话管理与多传输层架构设计

**日期**：2026-02-15
**版本**：1.0
**状态**：已批准

## 1. 背景与目标

### 1.1 当前问题

1. **跨传输层隔离**：`bin/agent-bus-proxy.ts` 创建独立的 BusEngine 实例，导致 HTTP 客户端（Claude Code）和 stdio 客户端（Codex CLI）无法互相发现 agent
2. **心跳不可靠**：依赖 LLM 手动调用 `bus_heartbeat` 工具，无法保证及时性
3. **传输层不完整**：仅支持 HTTP，缺少 WebSocket 和 IPC 传输层
4. **运维能力不足**：缺少完整的日志、指标和可观测性支持

### 1.2 设计目标

1. **统一会话管理**：所有传输层共享同一个 BusEngine 实例，实现跨传输层的 agent 发现和通信
2. **可靠保活**：程序化的自动心跳机制，绑定到 session 生命周期
3. **生产级多传输**：支持 HTTP、WebSocket、IPC 三种传输协议作为一等公民
4. **完整可观测性**：结构化日志、性能指标、健康检查，满足生产运维需求
5. **CPU Bus 架构**：实现类似 CPU 总线的架构，支持双向通信和中断处理

### 1.3 架构映射：CPU Bus → AgentBus

```
CPU 总线架构              AgentBus 实现
═══════════════════════════════════════════════════
地址总线 (Address Bus)  →  Registry（agent 注册与发现）
数据总线 (Data Bus)      →  MessageQueue（消息传递）
控制总线 (Control Bus)   →  IRQController（中断信号）
总线控制器               →  SessionManager（连接生命周期）
外围设备                 →  Transports（HTTP/WebSocket/IPC）
```

## 2. 架构设计

### 2.1 整体架构

```
┌─────────────────────────────────────────────────────────────┐
│                        Clients                              │
│  Claude Code    Cursor    Gemini    Web UI    Codex CLI    │
│   (HTTP)        (HTTP)    (HTTP)   (WebSocket)   (IPC)     │
└──────┬────────────┬─────────┬──────────┬──────────┬─────────┘
       │            │         │          │          │
       ▼            ▼         ▼          ▼          ▼
┌──────────────────────────────────────────────────────────────┐
│                    Transport Layer                           │
│  ┌──────────┐  ┌──────────┐  ┌──────────┐                  │
│  │  HTTP    │  │WebSocket │  │   IPC    │                  │
│  │:9800/mcp │  │:9801/mcp │  │ socket   │                  │
│  └────┬─────┘  └────┬─────┘  └────┬─────┘                  │
└───────┼─────────────┼─────────────┼─────────────────────────┘
        │             │             │
        └─────────────┼─────────────┘
                      ▼
        ┌─────────────────────────────┐
        │     SessionManager          │
        │  - createSession()          │
        │  - closeSession()           │
        │  - bindAgent()              │
        │  - auto-heartbeat daemon    │
        └──────────┬──────────────────┘
                   │
                   ▼
        ┌─────────────────────────────┐
        │        BusEngine            │
        │  ┌──────────────────────┐   │
        │  │  Registry (Address)  │   │
        │  │  - register()        │   │
        │  │  - listAll()         │   │
        │  │  - touch()           │   │
        │  └──────────────────────┘   │
        │  ┌──────────────────────┐   │
        │  │ MessageQueue (Data)  │   │
        │  │  - send()            │   │
        │  │  - poll()            │   │
        │  └──────────────────────┘   │
        │  ┌──────────────────────┐   │
        │  │IRQController(Control)│   │
        │  │  - signal()          │   │
        │  │  - query()           │   │
        │  └──────────────────────┘   │
        └─────────────────────────────┘
```

### 2.2 核心组件

#### 2.2.1 SessionManager（会话管理器）

**职责**：
- 统一管理所有传输层的 session 生命周期
- 提供自动心跳守护进程
- 绑定 agent 与 session，确保生命周期一致

**接口设计**：

```typescript
export interface Session {
  sessionId: string;
  transport: TransportType;
  connection: TransportConnection;
  agentIds: Set<string>;
  lastActivity: number;
  createdAt: number;
}

export class SessionManager {
  private sessions = new Map<string, Session>();
  private agentToSession = new Map<string, string>();
  private heartbeatTimer: NodeJS.Timeout | null = null;

  constructor(private engine: BusEngine) {}

  // Session 生命周期
  createSession(transport: TransportType, connection: TransportConnection): string;
  closeSession(sessionId: string): Promise<void>;
  getSession(sessionId: string): Session | undefined;

  // Agent 绑定
  bindAgent(sessionId: string, agentId: string): void;
  unbindAgent(agentId: string): void;

  // 活动追踪
  touchSession(sessionId: string): void;

  // 自动心跳
  start(): void;
  stop(): void;

  private startHeartbeatDaemon(): void {
    this.heartbeatTimer = setInterval(() => {
      const now = Date.now();

      for (const [sessionId, session] of this.sessions.entries()) {
        const inactiveMs = now - session.lastActivity;

        // 检查 session 超时
        if (inactiveMs > SESSION_TIMEOUT_MS) {
          logger.warn('Session timeout detected', {
            sessionId,
            transport: session.transport,
            inactiveMs,
            agentIds: Array.from(session.agentIds)
          });

          this.closeSession(sessionId).catch((err) => {
            logger.error('Failed to close timed-out session', err, {
              sessionId
            });
          });
          continue;
        }

        // 为所有绑定的 agent 发送心跳
        for (const agentId of session.agentIds) {
          try {
            this.engine.registry.touch(agentId);
            logger.debug('Heartbeat sent', {
              sessionId,
              agentId,
              transport: session.transport
            });
          } catch (error) {
            logger.error('Heartbeat failed', error as Error, {
              sessionId,
              agentId
            });
          }
        }
      }
    }, HEARTBEAT_INTERVAL_MS); // 20 秒
  }
}
```

#### 2.2.2 TransportServer（传输层基类）

**抽象基类**，定义所有传输层的通用接口：

```typescript
export type TransportType = 'http' | 'websocket' | 'ipc';

export interface TransportConfig {
  port?: number;
  socketPath?: string;
  [key: string]: any;
}

export abstract class TransportServer {
  constructor(
    protected sessionManager: SessionManager,
    protected config: TransportConfig
  ) {}

  abstract start(): Promise<void>;
  abstract stop(): Promise<void>;
  abstract getType(): TransportType;
  abstract getEndpoint(): string;
}
```

#### 2.2.3 HTTP Transport

**端口**：9800
**用途**：Claude Code、Cursor、Gemini 等 AI 客户端

```typescript
export class HTTPServer extends TransportServer {
  private app: express.Application;
  private server: http.Server | null = null;

  async start(): Promise<void> {
    this.app = express();

    // CORS 支持
    this.app.use((req, res, next) => {
      res.header('Access-Control-Allow-Origin', '*');
      res.header('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
      res.header('Access-Control-Allow-Headers', 'Content-Type, Accept, mcp-session-id');
      res.header('Access-Control-Expose-Headers', 'mcp-session-id');
      next();
    });

    // MCP 端点
    this.app.post('/mcp', async (req, res) => {
      const sessionId = req.headers['mcp-session-id'] as string | undefined;

      let session: Session;
      if (sessionId && this.sessionManager.getSession(sessionId)) {
        session = this.sessionManager.getSession(sessionId)!;
      } else {
        // 创建新 session
        const newSessionId = this.sessionManager.createSession('http', req);
        session = this.sessionManager.getSession(newSessionId)!;
        res.setHeader('mcp-session-id', newSessionId);
      }

      // 刷新 session 活动时间
      this.sessionManager.touchSession(session.sessionId);

      // 处理 MCP 请求
      await this.handleMCPRequest(session, req, res);
    });

    // 健康检查
    this.app.get('/health', (req, res) => { /* ... */ });

    // Prometheus 指标
    this.app.get('/metrics', (req, res) => { /* ... */ });

    this.server = this.app.listen(this.config.port);
    logger.info('HTTP server started', {
      transport: 'http',
      port: this.config.port
    });
  }

  getType(): TransportType { return 'http'; }
  getEndpoint(): string { return `http://localhost:${this.config.port}/mcp`; }
}
```

#### 2.2.4 WebSocket Transport

**端口**：9801
**用途**：Web UI、浏览器客户端，支持真正的双向实时通信

```typescript
export class WebSocketServer extends TransportServer {
  private wss: WebSocketServer | null = null;

  async start(): Promise<void> {
    this.wss = new WebSocketServer({ port: this.config.port });

    this.wss.on('connection', (ws, req) => {
      const traceId = randomUUID();

      logger.info('WebSocket connection established', {
        transport: 'websocket',
        clientIp: req.socket.remoteAddress,
        traceId
      });

      // 创建 session
      const sessionId = this.sessionManager.createSession('websocket', ws);

      ws.on('message', async (data) => {
        try {
          const request = JSON.parse(data.toString());
          this.sessionManager.touchSession(sessionId);

          const response = await this.handleMCPRequest(sessionId, request);
          ws.send(JSON.stringify(response));

        } catch (error) {
          logger.error('WebSocket message error', error as Error, {
            sessionId,
            traceId
          });
        }
      });

      ws.on('close', () => {
        logger.info('WebSocket connection closed', { sessionId, traceId });
        this.sessionManager.closeSession(sessionId);
      });

      ws.on('error', (error) => {
        logger.error('WebSocket error', error, { sessionId, traceId });
      });
    });

    logger.info('WebSocket server started', {
      transport: 'websocket',
      port: this.config.port
    });
  }

  getType(): TransportType { return 'websocket'; }
  getEndpoint(): string { return `ws://localhost:${this.config.port}/mcp`; }
}
```

#### 2.2.5 IPC Transport

**协议**：Unix Domain Socket (macOS/Linux) + Named Pipes (Windows)
**用途**：本地 stdio 客户端（Codex CLI）
**库**：node-ipc（跨平台支持）

```typescript
import ipc from 'node-ipc';

export class IPCServer extends TransportServer {
  private ipc = ipc;

  async start(): Promise<void> {
    this.ipc.config.id = 'agent-bus';
    this.ipc.config.retry = 1500;
    this.ipc.config.silent = false;

    // 自动选择平台方案
    if (process.platform === 'win32') {
      // Windows: Named Pipes
      this.ipc.config.socketRoot = '\\\\.\\pipe\\';
    } else {
      // Unix: Unix Domain Socket
      this.ipc.config.socketRoot = '/tmp/';
    }

    this.ipc.serve(() => {
      const socketPath = this.ipc.config.socketRoot + this.ipc.config.id;
      logger.info('IPC server started', {
        transport: 'ipc',
        socketPath
      });

      this.ipc.server.on('connect', (socket) => {
        const clientId = socket.id;
        const sessionId = this.sessionManager.createSession('ipc', socket);

        logger.info('IPC client connected', {
          transport: 'ipc',
          clientId,
          sessionId
        });
      });

      this.ipc.server.on('message', async (data, socket) => {
        try {
          const request = JSON.parse(data);
          const sessionId = this.getSessionIdBySocket(socket);

          if (!sessionId) {
            throw new Error('Session not found for socket');
          }

          this.sessionManager.touchSession(sessionId);

          const response = await this.handleMCPRequest(sessionId, request);
          this.ipc.server.emit(socket, 'message', JSON.stringify(response));

        } catch (error) {
          logger.error('IPC message error', error as Error, {
            clientId: socket.id
          });
        }
      });

      this.ipc.server.on('socket.disconnected', (socket, destroyedSocketID) => {
        logger.warn('IPC client disconnected', {
          transport: 'ipc',
          clientId: destroyedSocketID
        });

        const sessionId = this.getSessionIdBySocket(socket);
        if (sessionId) {
          this.sessionManager.closeSession(sessionId);
        }
      });
    });

    this.ipc.server.start();
  }

  getType(): TransportType { return 'ipc'; }
  getEndpoint(): string {
    const root = this.ipc.config.socketRoot;
    const id = this.ipc.config.id;
    return process.platform === 'win32'
      ? `${root}${id}`
      : `${root}${id}`;
  }
}
```

### 2.3 配置管理

```typescript
// src/utils/config.ts
export interface Config {
  // 传输层配置
  transports: {
    http: {
      enabled: boolean;
      port: number;
    };
    websocket: {
      enabled: boolean;
      port: number;
    };
    ipc: {
      enabled: boolean;
      socketPath?: string; // 可选自定义路径
    };
  };

  // 心跳配置
  heartbeat: {
    intervalMs: number;      // 心跳发送间隔（默认 20s）
    sessionTimeoutMs: number; // Session 超时时间（默认 60s）
    agentTimeoutMs: number;   // Agent 离线判定（默认 60s）
  };

  // 日志配置
  logging: {
    level: 'debug' | 'info' | 'warn' | 'error';
    format: 'json' | 'pretty';
    outputs: {
      console: boolean;
      file: {
        enabled: boolean;
        path: string;
        maxSize: string;
        maxFiles: number;
      };
      elasticsearch?: {
        enabled: boolean;
        node: string;
        index: string;
      };
    };
  };

  // 可观测性
  observability: {
    metrics: {
      enabled: boolean;
      port: number; // Prometheus 端口（默认 9802）
    };
    tracing: {
      enabled: boolean;
      samplingRate: number; // 0.0 - 1.0
    };
  };

  // 消息队列限制
  queue: {
    maxQueueSize: number;    // 单个 agent 队列最大消息数
    messageTTLMs: number;    // 消息过期时间
  };
}

export const defaultConfig: Config = {
  transports: {
    http: { enabled: true, port: 9800 },
    websocket: { enabled: true, port: 9801 },
    ipc: { enabled: true }
  },
  heartbeat: {
    intervalMs: 20_000,
    sessionTimeoutMs: 60_000,
    agentTimeoutMs: 60_000
  },
  logging: {
    level: 'info',
    format: process.env.NODE_ENV === 'production' ? 'json' : 'pretty',
    outputs: {
      console: true,
      file: {
        enabled: true,
        path: './logs/agent-bus.log',
        maxSize: '100m',
        maxFiles: 10
      }
    }
  },
  observability: {
    metrics: { enabled: true, port: 9802 },
    tracing: { enabled: true, samplingRate: 0.1 }
  },
  queue: {
    maxQueueSize: 1000,
    messageTTLMs: 300_000 // 5 分钟
  }
};
```

## 3. 数据流设计

### 3.1 Agent 注册流程（跨传输发现）

```
Claude Code (HTTP)                 SessionManager              BusEngine              Codex CLI (IPC)
      │                                  │                         │                        │
      │─────register(leader)────────────>│                         │                        │
      │                                  │──create session S1─────>│                        │
      │                                  │──registry.register─────>│                        │
      │                                  │  (leader, S1)            │                        │
      │<─────OK (sessionId=S1)───────────│                         │                        │
      │                                  │                         │                        │
      │                                  │    [20s heartbeat]      │                        │
      │                                  │──registry.touch─────────>│                        │
      │                                  │  (leader)                │                        │
      │                                  │                         │                        │
      │                                  │                         │<─register(worker)──────│
      │                                  │<───create session S2────│                        │
      │                                  │<───registry.register────│                        │
      │                                  │    (worker, S2)          │                        │
      │                                  │──────OK (sessionId=S2)─────────────────────────>│
      │                                  │                         │                        │
      │─────bus_list_agents─────────────>│──registry.listAll──────>│                        │
      │<────[leader, worker]─────────────│<────────────────────────│                        │
      │                                  │                         │                        │
      │                                  │                         │<──bus_list_agents──────│
      │                                  │──registry.listAll──────>│                        │
      │                                  │──────[leader, worker]──────────────────────────>│
```

**关键点**：
1. 不同传输层创建不同 session，但注册到同一个 Registry
2. 自动心跳每 20 秒刷新所有活跃 session 绑定的 agent
3. 任意 agent 都能通过 `bus_list_agents` 发现其他 agent

### 3.2 跨传输消息传递

```
Leader (HTTP/S1)              MessageQueue              Worker (IPC/S2)
      │                            │                          │
      │─bus_send──────────────────>│                          │
      │ {to:worker, task:"analyze"}│                          │
      │<─OK (msgId=M1)─────────────│                          │
      │                            │                          │
      │                            │<──bus_poll───────────────│
      │                            │   {for:worker}           │
      │                            │───[M1:task]─────────────>│
      │                            │                          │
      │                            │<──bus_send───────────────│
      │                            │   {to:leader, result:"done"}
      │                            │                          │
      │─bus_poll──────────────────>│                          │
      │ {for:leader}               │                          │
      │<─[M2:result]───────────────│                          │
```

**关键点**：
1. 消息存储在 MessageQueue（数据总线）
2. 发送者和接收者的传输层类型透明
3. 实现真正的双向通信

### 3.3 中断信号传递

```
Coordinator (WebSocket/S3)    IRQController           Worker (HTTP/S1)
      │                            │                        │
      │─bus_interrupt─────────────>│                        │
      │ {target:leader, sig:SUSPEND}                        │
      │<─OK (irqId=I1)─────────────│                        │
      │                            │                        │
      │                            │<──bus_query_irq────────│
      │                            │   {for:leader}         │
      │                            │───[I1:SUSPEND]────────>│
      │                            │                        │
      │                            │<──bus_clear_irq────────│
      │                            │   {irqId:I1}           │
      │                            │───OK──────────────────>│
```

**支持的中断信号**：
- **INT**：中断当前操作
- **SUSPEND**：暂停执行
- **RESUME**：恢复执行
- **PREEMPT**：抢占式调度
- **TRAP**：异常陷阱

### 3.4 Session 生命周期

```
Client                SessionManager         BusEngine           Agent
  │                         │                    │                 │
  │─connect────────────────>│                    │                 │
  │                         │──create session S4─>│                 │
  │<─sessionId=S4───────────│                    │                 │
  │                         │                    │                 │
  │─register(my-agent)─────>│────────────────────>│──create agent──>│
  │                         │──bindAgent─────────>│                 │
  │                         │  (S4, my-agent)     │                 │
  │                         │                    │                 │
  │      [every 20s]        │                    │                 │
  │                         │──registry.touch────>│──update lastHB──>│
  │                         │  (my-agent)         │                 │
  │                         │                    │                 │
  │─disconnect──────────────>│                    │                 │
  │                         │──closeSession(S4)──>│                 │
  │                         │──registry.unregister>│──cleanup agent──>│
  │                         │  (my-agent)         │                 │
```

**关键点**：
1. Session 创建自动启用心跳
2. Agent 生命周期绑定到 session
3. Session 关闭自动清理所有绑定的 agent

## 4. 错误处理与可观测性

### 4.1 结构化日志系统

**日志库**：pino
**日志格式**：JSON（生产）/ Pretty（开发）

```typescript
// src/utils/logger.ts
export interface LogContext {
  sessionId?: string;
  agentId?: string;
  transport?: TransportType;
  messageId?: string;
  irqId?: string;
  traceId?: string;
}

export class ProductionLogger {
  private logger: pino.Logger;

  constructor(config: LogConfig) {
    this.logger = pino({
      level: config.level,
      transport: {
        targets: [
          // 控制台
          { target: 'pino-pretty', level: 'info' },
          // 文件
          { target: 'pino/file', level: 'debug', options: { destination: config.logFile } },
          // Elasticsearch（可选）
          { target: 'pino-elasticsearch', level: 'info', options: { node: config.esUrl } }
        ]
      }
    });
  }

  debug(msg: string, ctx?: LogContext): void;
  info(msg: string, ctx?: LogContext): void;
  warn(msg: string, ctx?: LogContext): void;
  error(msg: string, error: Error, ctx?: LogContext): void;

  startTrace(operation: string, ctx?: LogContext): TraceSpan;
}
```

### 4.2 关键错误场景

#### 场景 1：Session 超时

```typescript
logger.warn('Session timeout detected', {
  sessionId,
  transport: session.transport,
  inactiveMs,
  agentIds: Array.from(session.agentIds)
});
```

#### 场景 2：Agent 注册冲突

```typescript
logger.error('Agent ID collision detected', new Error('Duplicate agent ID'), {
  agentId,
  existingSessionId: existing.sessionId,
  newSessionId: sessionId
});
```

#### 场景 3：消息队列溢出

```typescript
logger.error('Message queue full', new Error('Queue overflow'), {
  messageId,
  agentId: message.to,
  queueSize: queue.length
});
```

#### 场景 4：传输层连接错误

```typescript
logger.error('WebSocket connection error', error, {
  transport: 'websocket',
  traceId
});
```

### 4.3 性能指标（Prometheus）

```typescript
// src/utils/metrics.ts
export class MetricsCollector {
  // 计数器
  private sessionsCreated: Counter;
  private sessionsClosed: Counter;
  private agentsRegistered: Counter;
  private messagesSent: Counter;
  private heartbeatsSent: Counter;

  // 直方图（延迟分布）
  private messageLatency: Histogram;
  private sessionDuration: Histogram;

  // 仪表盘（当前值）
  private activeSessions: Gauge;
  private activeAgents: Gauge;
  private queuedMessages: Gauge;

  getMetrics(): string; // Prometheus 格式
}
```

**暴露端点**：`GET /metrics` (端口 9802)

### 4.4 健康检查

```typescript
// GET /health
{
  "status": "ok",
  "timestamp": "2026-02-15T11:45:00.000Z",
  "uptime": 3600,
  "components": {
    "sessionManager": {
      "activeSessions": 42,
      "sessionsByTransport": {
        "http": 25,
        "websocket": 10,
        "ipc": 7
      }
    },
    "registry": {
      "activeAgents": 42,
      "agentsByRole": {
        "leader": 3,
        "worker": 39
      }
    },
    "messageQueue": {
      "queuedMessages": 15,
      "longestQueue": 5
    },
    "irqController": {
      "pendingInterrupts": 2
    }
  },
  "system": {
    "memory": { "rss": 150000000, "heapUsed": 100000000 },
    "cpu": { "user": 500000, "system": 200000 }
  }
}
```

### 4.5 运维场景

**排查 agent 离线**：
```bash
tail -f logs/agent-bus.log | grep "worker-agent-123"
# 输出：Session timeout detected, Agent unregistered
```

**监控消息积压**：
```promql
agent_bus_queued_messages > 100
```

**查看实时状态**：
```bash
curl http://localhost:9800/health | jq
```

## 5. 测试策略

### 5.1 测试金字塔

```
       /\
      /  \  E2E Tests（端到端）
     /    \  - 跨传输层集成场景
    /------\  - 真实客户端模拟
   /        \ Integration Tests（集成）
  /          \ - SessionManager + Transport
 /            \ - BusEngine 组件协作
/--------------\ Unit Tests（单元）
                 - Registry/MessageQueue/IRQController
```

### 5.2 单元测试

**框架**：Vitest
**覆盖率要求**：80% 行/函数覆盖率

```typescript
// tests/unit/core/registry.test.ts
describe('Registry', () => {
  it('should register a new agent', () => { /* ... */ });
  it('should throw on duplicate agent ID', () => { /* ... */ });
  it('should sweep offline agents', () => { /* ... */ });
});

// tests/unit/core/message-queue.test.ts
describe('MessageQueue', () => {
  it('should deliver message to recipient', () => { /* ... */ });
  it('should handle queue overflow', () => { /* ... */ });
  it('should remove expired messages', () => { /* ... */ });
});
```

### 5.3 集成测试

```typescript
// tests/integration/session-manager.test.ts
describe('SessionManager Integration', () => {
  it('should create session on HTTP connection', async () => { /* ... */ });
  it('should auto-heartbeat bound agents', async () => { /* ... */ });
  it('should cleanup agents when session closes', async () => { /* ... */ });
});

// tests/integration/cross-transport.test.ts
describe('Cross-Transport Communication', () => {
  it('should discover agents across transports', async () => {
    // HTTP 注册 leader，IPC 注册 worker
    // WebSocket 客户端应能看到两者
  });

  it('should send messages across transports', async () => {
    // HTTP → IPC → HTTP 消息往返
  });

  it('should send interrupts across transports', async () => {
    // WebSocket → HTTP 中断信号
  });
});
```

### 5.4 端到端测试

```typescript
// tests/e2e/real-world-scenario.test.ts
describe('Real-world Scenario: Multi-Agent Collaboration', () => {
  it('should complete a full task workflow', async () => {
    // 1. Claude Code (HTTP) 注册为 Leader
    // 2. 三个 Codex CLI (IPC) 注册为 Workers
    // 3. Leader 发现 Workers
    // 4. Leader 分配任务
    // 5. Workers 执行并回复
    // 6. Leader 收集结果
  });
});
```

### 5.5 性能与压力测试

```typescript
// tests/performance/load.test.ts
describe('Performance Tests', () => {
  it('should handle 1000 concurrent sessions', async () => {
    // autocannon 压测
    // 99% 延迟 < 100ms
  });

  it('should handle message flood', async () => {
    // 100 发送者 × 1000 消息 → 1 接收者
    // 验证无丢失，< 60s 完成
  });
});
```

### 5.6 混沌测试（可选）

```typescript
// tests/chaos/resilience.test.ts
describe('Chaos Tests', () => {
  it('should recover from transport failure', async () => {
    // 模拟网络故障 → 重启 → 验证恢复
  });

  it('should handle random agent crashes', async () => {
    // 10 agents → 随机 kill 3 个 → 验证剩余 7 个正常
  });
});
```

### 5.7 CI/CD 集成

```yaml
# .github/workflows/test.yml
name: Test
on: [push, pull_request]
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v3
      - uses: actions/setup-node@v3
        with:
          node-version: '20'
      - run: npm ci
      - run: npm run test:unit
      - run: npm run test:integration
      - run: npm run test:e2e
      - run: npm run test:coverage
      - uses: codecov/codecov-action@v3
```

## 6. 实施计划

### 6.1 架构验证 ✅

**验证指标**：
- ✅ **可靠保活**：SessionManager 自动心跳，20 秒间隔，程序化独立于 LLM
- ✅ **双向通信**：WebSocket 全双工 + MessageQueue 任意 agent 互通
- ✅ **中断处理**：IRQController 提供 5 种信号，跨传输层传递
- ✅ **CPU Bus 架构**：Registry(地址) + MessageQueue(数据) + IRQController(控制)

### 6.2 实施阶段

**阶段 1：核心重构**（3-4 天）
1. 实现 SessionManager
2. 重构现有 HTTP transport 接入 SessionManager
3. 修改 daemon 启动流程

**阶段 2：新传输层**（2-3 天）
4. 实现 WebSocket transport
5. 实现 IPC transport
6. 重构 stdio-proxy 连接 IPC

**阶段 3：可观测性**（2-3 天）
7. 升级日志系统（pino + 多输出）
8. 添加 Prometheus 指标
9. 增强健康检查端点

**阶段 4：测试覆盖**（3-4 天）
10. 单元测试（80% 覆盖率）
11. 集成测试（跨传输场景）
12. 端到端测试（真实协作流程）
13. 性能测试（1000 并发 + 消息洪水）

**阶段 5：文档与发布**（1-2 天）
14. 更新 README 和 API 文档
15. 编写运维手册
16. 发布 v1.0.0

**总计**：11-16 天

### 6.3 回滚方案

- 保留现有 `bin/agent-bus-daemon.ts` 和 `bin/agent-bus-proxy.ts` 作为备份
- 使用 git feature branch 开发，完成测试后再合并
- 如遇严重问题，可快速回滚到旧版本

## 7. 风险与缓解

### 7.1 已识别风险

| 风险 | 影响 | 概率 | 缓解措施 |
|------|------|------|----------|
| 多传输层增加复杂度 | 高 | 中 | 抽象 TransportServer 基类统一接口 |
| IPC 跨平台兼容性 | 中 | 低 | 使用 node-ipc 库，自动处理平台差异 |
| 心跳机制性能开销 | 低 | 低 | 20s 间隔，异步处理，负载可控 |
| 现有客户端兼容性 | 高 | 低 | HTTP 接口保持向后兼容 |

### 7.2 性能考量

- **心跳开销**：20 秒间隔，100 agents = 5 RPS，可忽略
- **内存占用**：Session Map + Agent Map，100 sessions ≈ 10 MB
- **并发能力**：Node.js event loop，理论支持 10k+ 并发连接
- **消息吞吐**：内存队列，单进程可达 100k+ msg/s

## 8. 总结

本设计通过引入 **SessionManager** 和 **多传输层架构**，彻底解决了当前 AgentBus 的以下核心问题：

1. **跨传输层隔离** → 统一 BusEngine，所有传输层共享状态
2. **心跳不可靠** → 自动心跳守护进程，绑定 session 生命周期
3. **传输层单一** → HTTP + WebSocket + IPC 三层并举
4. **运维能力弱** → 结构化日志 + 性能指标 + 健康检查

**架构亮点**：
- 🚀 **CPU Bus 设计**：Registry(地址) + MessageQueue(数据) + IRQController(控制)
- 🔄 **真正双向通信**：WebSocket 全双工 + 跨传输消息传递
- ⏱️ **可靠保活**：程序化自动心跳，独立于 LLM 行为
- 📊 **生产级运维**：Prometheus 指标 + 结构化日志 + 健康检查
- 🧪 **完整测试覆盖**：单元 + 集成 + E2E + 性能 + 混沌

**预期成果**：
- Claude Code（HTTP）和 Codex CLI（IPC）可以互相发现和通信
- Agent 自动保活，无需手动心跳
- 支持 Web UI（WebSocket）实时监控
- 完整的可观测性支持生产运维
- 80%+ 测试覆盖率保证质量

---

**批准人**：[@用户]
**批准日期**：2026-02-15
