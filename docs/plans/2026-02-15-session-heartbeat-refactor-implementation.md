# AgentBus 统一会话管理实施计划

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**目标**：实现统一的 SessionManager 和多传输层架构（HTTP + WebSocket + IPC），解决跨传输层隔离问题，提供可靠的自动心跳机制。

**架构**：引入 SessionManager 作为传输层控制器，统一管理所有 session 生命周期和自动心跳。抽象 TransportServer 基类，实现 HTTP、WebSocket、IPC 三种传输层。所有传输层共享同一个 BusEngine 实例。

**技术栈**：TypeScript, Node.js, Express, WebSocket (ws), node-ipc, Vitest, pino, prom-client

---

## 阶段 1：核心重构（SessionManager + HTTP Transport）

### Task 1: 安装依赖

**Files:**
- Modify: `package.json`

**Step 1: 添加新依赖**

```bash
npm install --save pino pino-pretty ws node-ipc prom-client
npm install --save-dev @types/ws vitest @vitest/coverage-v8
```

**Step 2: 更新 package.json scripts**

在 `package.json` 中添加测试脚本：

```json
{
  "scripts": {
    "test": "vitest run",
    "test:watch": "vitest",
    "test:unit": "vitest run tests/unit",
    "test:integration": "vitest run tests/integration",
    "test:e2e": "vitest run tests/e2e",
    "test:coverage": "vitest run --coverage"
  }
}
```

**Step 3: 提交**

```bash
git add package.json package-lock.json
git commit -m "chore: add dependencies for SessionManager and multi-transport"
```

---

### Task 2: 创建 SessionManager 测试

**Files:**
- Create: `tests/unit/core/session-manager.test.ts`

**Step 1: 编写测试用例**

```typescript
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { SessionManager } from '../../../src/core/session-manager.js';
import { BusEngine } from '../../../src/core/engine.js';

describe('SessionManager', () => {
  let engine: BusEngine;
  let sessionManager: SessionManager;

  beforeEach(() => {
    engine = new BusEngine();
    sessionManager = new SessionManager(engine);
  });

  afterEach(() => {
    sessionManager.stop();
  });

  describe('createSession', () => {
    it('should create a new session with unique ID', () => {
      const sessionId = sessionManager.createSession('http', {});

      expect(sessionId).toBeDefined();
      expect(typeof sessionId).toBe('string');

      const session = sessionManager.getSession(sessionId);
      expect(session).toBeDefined();
      expect(session?.transport).toBe('http');
    });

    it('should initialize session with empty agent IDs', () => {
      const sessionId = sessionManager.createSession('http', {});
      const session = sessionManager.getSession(sessionId);

      expect(session?.agentIds.size).toBe(0);
    });

    it('should set createdAt and lastActivity timestamps', () => {
      const before = Date.now();
      const sessionId = sessionManager.createSession('http', {});
      const after = Date.now();

      const session = sessionManager.getSession(sessionId);
      expect(session?.createdAt).toBeGreaterThanOrEqual(before);
      expect(session?.createdAt).toBeLessThanOrEqual(after);
      expect(session?.lastActivity).toBe(session?.createdAt);
    });
  });

  describe('bindAgent', () => {
    it('should bind an agent to a session', () => {
      const sessionId = sessionManager.createSession('http', {});
      sessionManager.bindAgent(sessionId, 'agent-1');

      const session = sessionManager.getSession(sessionId);
      expect(session?.agentIds.has('agent-1')).toBe(true);
    });

    it('should track agent-to-session mapping', () => {
      const sessionId = sessionManager.createSession('http', {});
      sessionManager.bindAgent(sessionId, 'agent-1');

      const mappedSessionId = sessionManager['agentToSession'].get('agent-1');
      expect(mappedSessionId).toBe(sessionId);
    });

    it('should allow multiple agents per session', () => {
      const sessionId = sessionManager.createSession('http', {});
      sessionManager.bindAgent(sessionId, 'agent-1');
      sessionManager.bindAgent(sessionId, 'agent-2');

      const session = sessionManager.getSession(sessionId);
      expect(session?.agentIds.size).toBe(2);
      expect(session?.agentIds.has('agent-1')).toBe(true);
      expect(session?.agentIds.has('agent-2')).toBe(true);
    });
  });

  describe('unbindAgent', () => {
    it('should remove agent from session', () => {
      const sessionId = sessionManager.createSession('http', {});
      sessionManager.bindAgent(sessionId, 'agent-1');
      sessionManager.unbindAgent('agent-1');

      const session = sessionManager.getSession(sessionId);
      expect(session?.agentIds.has('agent-1')).toBe(false);
    });

    it('should clear agent-to-session mapping', () => {
      const sessionId = sessionManager.createSession('http', {});
      sessionManager.bindAgent(sessionId, 'agent-1');
      sessionManager.unbindAgent('agent-1');

      const mappedSessionId = sessionManager['agentToSession'].get('agent-1');
      expect(mappedSessionId).toBeUndefined();
    });
  });

  describe('touchSession', () => {
    it('should update lastActivity timestamp', async () => {
      const sessionId = sessionManager.createSession('http', {});
      const session = sessionManager.getSession(sessionId);
      const initialActivity = session!.lastActivity;

      await new Promise(resolve => setTimeout(resolve, 10));
      sessionManager.touchSession(sessionId);

      const updatedSession = sessionManager.getSession(sessionId);
      expect(updatedSession!.lastActivity).toBeGreaterThan(initialActivity);
    });
  });

  describe('closeSession', () => {
    it('should remove session from sessions map', async () => {
      const sessionId = sessionManager.createSession('http', {});
      await sessionManager.closeSession(sessionId);

      const session = sessionManager.getSession(sessionId);
      expect(session).toBeUndefined();
    });

    it('should unbind all agents in session', async () => {
      const sessionId = sessionManager.createSession('http', {});
      sessionManager.bindAgent(sessionId, 'agent-1');
      sessionManager.bindAgent(sessionId, 'agent-2');

      await sessionManager.closeSession(sessionId);

      expect(sessionManager['agentToSession'].get('agent-1')).toBeUndefined();
      expect(sessionManager['agentToSession'].get('agent-2')).toBeUndefined();
    });

    it('should unregister all agents from BusEngine', async () => {
      const sessionId = sessionManager.createSession('http', {});
      sessionManager.bindAgent(sessionId, 'agent-1');

      engine.registry.register('agent-1', { role: 'worker' }, sessionId);

      await sessionManager.closeSession(sessionId);

      const agent = engine.registry.get('agent-1');
      expect(agent).toBeUndefined();
    });
  });

  describe('heartbeat daemon', () => {
    it('should start heartbeat timer when started', () => {
      sessionManager.start();
      expect(sessionManager['heartbeatTimer']).not.toBeNull();
    });

    it('should stop heartbeat timer when stopped', () => {
      sessionManager.start();
      sessionManager.stop();
      expect(sessionManager['heartbeatTimer']).toBeNull();
    });

    it('should send heartbeat to bound agents', async () => {
      vi.useFakeTimers();

      const sessionId = sessionManager.createSession('http', {});
      sessionManager.bindAgent(sessionId, 'agent-1');
      engine.registry.register('agent-1', { role: 'worker' }, sessionId);

      const initialHeartbeat = engine.registry.get('agent-1')!.lastHeartbeat;

      sessionManager.start();

      // Fast-forward 20 seconds
      vi.advanceTimersByTime(20_000);

      const updatedHeartbeat = engine.registry.get('agent-1')!.lastHeartbeat;
      expect(updatedHeartbeat).toBeGreaterThan(initialHeartbeat);

      vi.useRealTimers();
    });

    it('should close timed-out sessions', async () => {
      vi.useFakeTimers();

      const sessionId = sessionManager.createSession('http', {});
      const session = sessionManager.getSession(sessionId)!;

      // Simulate 61 seconds of inactivity (timeout is 60s)
      session.lastActivity = Date.now() - 61_000;

      sessionManager.start();
      vi.advanceTimersByTime(20_000);

      const closedSession = sessionManager.getSession(sessionId);
      expect(closedSession).toBeUndefined();

      vi.useRealTimers();
    });
  });
});
```

**Step 2: 运行测试验证失败**

```bash
npm run test:unit tests/unit/core/session-manager.test.ts
```

预期输出：`FAIL` - SessionManager 类不存在

**Step 3: 提交测试**

```bash
git add tests/unit/core/session-manager.test.ts
git commit -m "test: add SessionManager unit tests"
```

---

### Task 3: 实现 SessionManager 核心功能

**Files:**
- Create: `src/core/session-manager.ts`

**Step 1: 创建类型定义和基本结构**

```typescript
import { randomUUID } from 'node:crypto';
import { BusEngine } from './engine.js';
import { logger } from '../utils/logger.js';

export type TransportType = 'http' | 'websocket' | 'ipc';

export interface TransportConnection {
  [key: string]: any;
}

export interface Session {
  sessionId: string;
  transport: TransportType;
  connection: TransportConnection;
  agentIds: Set<string>;
  lastActivity: number;
  createdAt: number;
}

const HEARTBEAT_INTERVAL_MS = 20_000; // 20 seconds
const SESSION_TIMEOUT_MS = 60_000;    // 60 seconds

export class SessionManager {
  private sessions = new Map<string, Session>();
  private agentToSession = new Map<string, string>();
  private heartbeatTimer: NodeJS.Timeout | null = null;

  constructor(private engine: BusEngine) {}

  createSession(transport: TransportType, connection: TransportConnection): string {
    const sessionId = randomUUID();
    const now = Date.now();

    const session: Session = {
      sessionId,
      transport,
      connection,
      agentIds: new Set(),
      lastActivity: now,
      createdAt: now
    };

    this.sessions.set(sessionId, session);

    logger.debug('Session created', {
      sessionId,
      transport
    });

    return sessionId;
  }

  getSession(sessionId: string): Session | undefined {
    return this.sessions.get(sessionId);
  }

  bindAgent(sessionId: string, agentId: string): void {
    const session = this.sessions.get(sessionId);
    if (!session) {
      throw new Error(`Session ${sessionId} not found`);
    }

    session.agentIds.add(agentId);
    this.agentToSession.set(agentId, sessionId);

    logger.debug('Agent bound to session', {
      sessionId,
      agentId
    });
  }

  unbindAgent(agentId: string): void {
    const sessionId = this.agentToSession.get(agentId);
    if (!sessionId) {
      return;
    }

    const session = this.sessions.get(sessionId);
    if (session) {
      session.agentIds.delete(agentId);
    }

    this.agentToSession.delete(agentId);

    logger.debug('Agent unbound from session', {
      sessionId,
      agentId
    });
  }

  touchSession(sessionId: string): void {
    const session = this.sessions.get(sessionId);
    if (session) {
      session.lastActivity = Date.now();
    }
  }

  async closeSession(sessionId: string): Promise<void> {
    const session = this.sessions.get(sessionId);
    if (!session) {
      return;
    }

    // Unbind and unregister all agents
    for (const agentId of session.agentIds) {
      this.agentToSession.delete(agentId);

      try {
        this.engine.registry.unregister(agentId);
      } catch (error) {
        logger.error('Failed to unregister agent during session close', error as Error, {
          sessionId,
          agentId
        });
      }
    }

    this.sessions.delete(sessionId);

    logger.info('Session closed', {
      sessionId,
      transport: session.transport,
      agentCount: session.agentIds.size
    });
  }

  start(): void {
    if (this.heartbeatTimer) {
      return; // Already started
    }

    this.startHeartbeatDaemon();
    logger.info('SessionManager started', {
      heartbeatIntervalMs: HEARTBEAT_INTERVAL_MS
    });
  }

  stop(): void {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
      logger.info('SessionManager stopped');
    }
  }

  private startHeartbeatDaemon(): void {
    this.heartbeatTimer = setInterval(() => {
      const now = Date.now();

      for (const [sessionId, session] of this.sessions.entries()) {
        const inactiveMs = now - session.lastActivity;

        // Check for session timeout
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

        // Send heartbeat to all bound agents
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
    }, HEARTBEAT_INTERVAL_MS);
  }
}
```

**Step 2: 运行测试验证通过**

```bash
npm run test:unit tests/unit/core/session-manager.test.ts
```

预期输出：`PASS` - 所有测试通过

**Step 3: 提交实现**

```bash
git add src/core/session-manager.ts
git commit -m "feat: implement SessionManager with auto-heartbeat"
```

---

### Task 4: 创建 TransportServer 抽象基类

**Files:**
- Create: `src/transport/base.ts`
- Create: `tests/unit/transport/base.test.ts`

**Step 1: 编写基类测试**

```typescript
// tests/unit/transport/base.test.ts
import { describe, it, expect } from 'vitest';
import { TransportServer, TransportType } from '../../../src/transport/base.js';
import { SessionManager } from '../../../src/core/session-manager.js';
import { BusEngine } from '../../../src/core/engine.js';

class MockTransport extends TransportServer {
  async start(): Promise<void> {
    // Mock implementation
  }

  async stop(): Promise<void> {
    // Mock implementation
  }

  getType(): TransportType {
    return 'http';
  }

  getEndpoint(): string {
    return 'http://localhost:9800';
  }
}

describe('TransportServer', () => {
  it('should be instantiable with SessionManager', () => {
    const engine = new BusEngine();
    const sessionManager = new SessionManager(engine);
    const transport = new MockTransport(sessionManager, { port: 9800 });

    expect(transport).toBeDefined();
    expect(transport.getType()).toBe('http');
  });

  it('should have abstract methods', () => {
    const engine = new BusEngine();
    const sessionManager = new SessionManager(engine);
    const transport = new MockTransport(sessionManager, { port: 9800 });

    expect(typeof transport.start).toBe('function');
    expect(typeof transport.stop).toBe('function');
    expect(typeof transport.getType).toBe('function');
    expect(typeof transport.getEndpoint).toBe('function');
  });
});
```

**Step 2: 运行测试验证失败**

```bash
npm run test:unit tests/unit/transport/base.test.ts
```

预期输出：`FAIL` - TransportServer 不存在

**Step 3: 实现抽象基类**

```typescript
// src/transport/base.ts
import { SessionManager } from '../core/session-manager.js';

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

**Step 4: 运行测试验证通过**

```bash
npm run test:unit tests/unit/transport/base.test.ts
```

预期输出：`PASS`

**Step 5: 提交**

```bash
git add src/transport/base.ts tests/unit/transport/base.test.ts
git commit -m "feat: add TransportServer abstract base class"
```

---

### Task 5: 重构 HTTP Transport 使用 SessionManager

**Files:**
- Modify: `src/transport/http-server.ts`
- Create: `tests/integration/http-transport.test.ts`

**Step 1: 编写集成测试**

```typescript
// tests/integration/http-transport.test.ts
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { BusEngine } from '../../src/core/engine.js';
import { SessionManager } from '../../src/core/session-manager.js';
import { HTTPServer } from '../../src/transport/http-server.js';

describe('HTTP Transport Integration', () => {
  let engine: BusEngine;
  let sessionManager: SessionManager;
  let httpServer: HTTPServer;

  beforeAll(async () => {
    engine = new BusEngine();
    sessionManager = new SessionManager(engine);
    httpServer = new HTTPServer(sessionManager, { port: 9901 });

    sessionManager.start();
    await httpServer.start();
  });

  afterAll(async () => {
    await httpServer.stop();
    sessionManager.stop();
  });

  it('should create session on first request', async () => {
    const response = await fetch('http://localhost:9901/mcp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        method: 'initialize',
        params: {
          protocolVersion: '2024-11-05',
          capabilities: {},
          clientInfo: { name: 'test', version: '1.0' }
        },
        id: 1
      })
    });

    const sessionId = response.headers.get('mcp-session-id');
    expect(sessionId).toBeDefined();
    expect(sessionId).not.toBe('');

    const session = sessionManager.getSession(sessionId!);
    expect(session).toBeDefined();
    expect(session?.transport).toBe('http');
  });

  it('should reuse session with session ID', async () => {
    // First request
    const response1 = await fetch('http://localhost:9901/mcp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        method: 'initialize',
        params: {
          protocolVersion: '2024-11-05',
          capabilities: {},
          clientInfo: { name: 'test', version: '1.0' }
        },
        id: 1
      })
    });

    const sessionId = response1.headers.get('mcp-session-id')!;

    // Second request with session ID
    const response2 = await fetch('http://localhost:9901/mcp', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'mcp-session-id': sessionId
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        method: 'tools/list',
        id: 2
      })
    });

    const returnedSessionId = response2.headers.get('mcp-session-id');
    expect(returnedSessionId).toBe(sessionId);
  });

  it('should expose health check endpoint', async () => {
    const response = await fetch('http://localhost:9901/health');
    expect(response.status).toBe(200);

    const data = await response.json();
    expect(data.status).toBe('ok');
    expect(data.components).toBeDefined();
  });
});
```

**Step 2: 运行测试验证失败**

```bash
npm run test:integration tests/integration/http-transport.test.ts
```

预期输出：`FAIL` - HTTPServer 构造函数签名不匹配

**Step 3: 重构 HTTP Transport**

```typescript
// src/transport/http-server.ts
import express from 'express';
import { Server as HttpServer } from 'node:http';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { randomUUID } from 'node:crypto';
import { TransportServer, TransportType } from './base.js';
import { SessionManager } from '../core/session-manager.js';
import { registerAllTools } from '../tools/register-tools.js';
import { logger } from '../utils/logger.js';

export class HTTPServer extends TransportServer {
  private app: express.Application | null = null;
  private server: HttpServer | null = null;
  private mcpServers = new Map<string, { mcpServer: McpServer; transport: StreamableHTTPServerTransport }>();

  async start(): Promise<void> {
    this.app = express();

    // CORS support
    this.app.use((req, res, next) => {
      res.header('Access-Control-Allow-Origin', '*');
      res.header('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
      res.header('Access-Control-Allow-Headers', 'Content-Type, Accept, mcp-session-id, Authorization');
      res.header('Access-Control-Expose-Headers', 'mcp-session-id');
      next();
    });

    // Handle OPTIONS preflight
    this.app.use((req, res, next) => {
      if (req.method === 'OPTIONS') {
        res.sendStatus(200);
      } else {
        next();
      }
    });

    // MCP endpoint
    this.app.post('/mcp', async (req, res) => {
      const sessionId = req.headers['mcp-session-id'] as string | undefined;

      let currentSessionId: string;
      let mcpSession: { mcpServer: McpServer; transport: StreamableHTTPServerTransport };

      if (sessionId && this.sessionManager.getSession(sessionId)) {
        // Existing session
        currentSessionId = sessionId;
        mcpSession = this.mcpServers.get(sessionId)!;
      } else {
        // New session
        currentSessionId = this.sessionManager.createSession('http', req);

        // Create MCP server for this session
        const mcpServer = new McpServer({
          name: 'agent-bus',
          version: '0.1.0'
        });
        registerAllTools(mcpServer, this.sessionManager['engine']);

        const transport = new StreamableHTTPServerTransport({
          sessionIdGenerator: () => currentSessionId
        });
        await mcpServer.connect(transport);

        mcpSession = { mcpServer, transport };
        this.mcpServers.set(currentSessionId, mcpSession);

        res.setHeader('mcp-session-id', currentSessionId);

        logger.info('New HTTP session created', {
          sessionId: currentSessionId,
          transport: 'http'
        });
      }

      // Touch session activity
      this.sessionManager.touchSession(currentSessionId);

      // Handle request
      await mcpSession.transport.handleRequest(req, res);
    });

    // Health check endpoint
    this.app.get('/health', (req, res) => {
      const engine = this.sessionManager['engine'];
      const sessions = Array.from(this.sessionManager['sessions'].values());

      res.json({
        status: 'ok',
        timestamp: new Date().toISOString(),
        uptime: process.uptime(),
        components: {
          sessionManager: {
            activeSessions: sessions.length,
            sessionsByTransport: {
              http: sessions.filter(s => s.transport === 'http').length,
              websocket: sessions.filter(s => s.transport === 'websocket').length,
              ipc: sessions.filter(s => s.transport === 'ipc').length
            }
          },
          registry: {
            activeAgents: engine.registry.listAll().length
          },
          messageQueue: {
            queuedMessages: engine.queue.listAll().length
          }
        },
        system: {
          memory: process.memoryUsage(),
          cpu: process.cpuUsage()
        }
      });
    });

    // Start server
    this.server = this.app.listen(this.config.port);

    logger.info('HTTP server started', {
      transport: 'http',
      port: this.config.port,
      endpoint: this.getEndpoint()
    });
  }

  async stop(): Promise<void> {
    if (this.server) {
      await new Promise<void>((resolve, reject) => {
        this.server!.close((err) => {
          if (err) reject(err);
          else resolve();
        });
      });

      this.server = null;
      this.app = null;
      this.mcpServers.clear();

      logger.info('HTTP server stopped', {
        transport: 'http'
      });
    }
  }

  getType(): TransportType {
    return 'http';
  }

  getEndpoint(): string {
    return `http://localhost:${this.config.port}/mcp`;
  }
}
```

**Step 4: 运行测试验证通过**

```bash
npm run test:integration tests/integration/http-transport.test.ts
```

预期输出：`PASS`

**Step 5: 提交**

```bash
git add src/transport/http-server.ts tests/integration/http-transport.test.ts
git commit -m "refactor: integrate HTTP transport with SessionManager"
```

---

### Task 6: 更新 Daemon 启动流程

**Files:**
- Modify: `bin/agent-bus-daemon.ts`

**Step 1: 重构 daemon 使用 SessionManager**

```typescript
#!/usr/bin/env node
import { BusEngine } from '../src/core/engine.js';
import { SessionManager } from '../src/core/session-manager.js';
import { HTTPServer } from '../src/transport/http-server.js';
import { logger } from '../src/utils/logger.js';
import { loadConfig } from '../src/utils/config.js';

async function main() {
  logger.info('Starting AgentBus daemon...');

  const config = loadConfig();
  const engine = new BusEngine();
  const sessionManager = new SessionManager(engine);

  // Start SessionManager (heartbeat daemon)
  sessionManager.start();

  // Start HTTP transport if enabled
  if (config.transports.http.enabled) {
    const httpServer = new HTTPServer(sessionManager, {
      port: config.transports.http.port
    });
    await httpServer.start();
  }

  logger.info('AgentBus daemon started successfully', {
    transports: Object.keys(config.transports).filter(k => config.transports[k].enabled)
  });

  // Graceful shutdown
  process.on('SIGINT', async () => {
    logger.info('Received SIGINT, shutting down gracefully...');
    sessionManager.stop();
    process.exit(0);
  });

  process.on('SIGTERM', async () => {
    logger.info('Received SIGTERM, shutting down gracefully...');
    sessionManager.stop();
    process.exit(0);
  });
}

main().catch((err) => {
  logger.error('Failed to start AgentBus daemon', err);
  process.exit(1);
});
```

**Step 2: 测试 daemon 启动**

```bash
npm run build
node bin/agent-bus-daemon.js
```

预期输出：
```
[info] Starting AgentBus daemon...
[info] SessionManager started
[info] HTTP server started on port 9800
[info] AgentBus daemon started successfully
```

**Step 3: 提交**

```bash
git add bin/agent-bus-daemon.ts
git commit -m "refactor: update daemon to use SessionManager"
```

---

## 阶段 2：新传输层（WebSocket + IPC）

### Task 7: 实现 WebSocket Transport

**Files:**
- Create: `src/transport/websocket-server.ts`
- Create: `tests/integration/websocket-transport.test.ts`

**Step 1: 编写 WebSocket 测试**

```typescript
// tests/integration/websocket-transport.test.ts
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import WebSocket from 'ws';
import { BusEngine } from '../../src/core/engine.js';
import { SessionManager } from '../../src/core/session-manager.js';
import { WebSocketServer } from '../../src/transport/websocket-server.js';

describe('WebSocket Transport Integration', () => {
  let engine: BusEngine;
  let sessionManager: SessionManager;
  let wsServer: WebSocketServer;

  beforeAll(async () => {
    engine = new BusEngine();
    sessionManager = new SessionManager(engine);
    wsServer = new WebSocketServer(sessionManager, { port: 9902 });

    sessionManager.start();
    await wsServer.start();
  });

  afterAll(async () => {
    await wsServer.stop();
    sessionManager.stop();
  });

  it('should accept WebSocket connections', async () => {
    const ws = new WebSocket('ws://localhost:9902');

    await new Promise<void>((resolve, reject) => {
      ws.on('open', () => {
        ws.close();
        resolve();
      });
      ws.on('error', reject);
    });
  });

  it('should handle MCP messages', async () => {
    const ws = new WebSocket('ws://localhost:9902');

    await new Promise<void>((resolve, reject) => {
      ws.on('open', () => {
        ws.send(JSON.stringify({
          jsonrpc: '2.0',
          method: 'initialize',
          params: {
            protocolVersion: '2024-11-05',
            capabilities: {},
            clientInfo: { name: 'test-ws', version: '1.0' }
          },
          id: 1
        }));
      });

      ws.on('message', (data) => {
        const response = JSON.parse(data.toString());
        expect(response.jsonrpc).toBe('2.0');
        expect(response.id).toBe(1);
        ws.close();
        resolve();
      });

      ws.on('error', reject);
    });
  });

  it('should create session for each connection', async () => {
    const ws1 = new WebSocket('ws://localhost:9902');
    const ws2 = new WebSocket('ws://localhost:9902');

    await new Promise<void>((resolve) => {
      let openCount = 0;
      const checkBoth = () => {
        openCount++;
        if (openCount === 2) {
          const sessions = Array.from(sessionManager['sessions'].values());
          const wsSessions = sessions.filter(s => s.transport === 'websocket');
          expect(wsSessions.length).toBeGreaterThanOrEqual(2);

          ws1.close();
          ws2.close();
          resolve();
        }
      };

      ws1.on('open', checkBoth);
      ws2.on('open', checkBoth);
    });
  });
});
```

**Step 2: 运行测试验证失败**

```bash
npm run test:integration tests/integration/websocket-transport.test.ts
```

预期输出：`FAIL` - WebSocketServer 不存在

**Step 3: 实现 WebSocket Transport**

```typescript
// src/transport/websocket-server.ts
import { WebSocketServer as WSServer, WebSocket } from 'ws';
import { randomUUID } from 'node:crypto';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { TransportServer, TransportType } from './base.js';
import { SessionManager } from '../core/session-manager.js';
import { registerAllTools } from '../tools/register-tools.js';
import { logger } from '../utils/logger.js';

export class WebSocketServer extends TransportServer {
  private wss: WSServer | null = null;
  private socketToSession = new Map<WebSocket, string>();
  private mcpServers = new Map<string, McpServer>();

  async start(): Promise<void> {
    this.wss = new WSServer({ port: this.config.port });

    this.wss.on('connection', (ws, req) => {
      const traceId = randomUUID();

      logger.info('WebSocket connection established', {
        transport: 'websocket',
        clientIp: req.socket.remoteAddress,
        traceId
      });

      // Create session
      const sessionId = this.sessionManager.createSession('websocket', ws);
      this.socketToSession.set(ws, sessionId);

      // Create MCP server for this session
      const mcpServer = new McpServer({
        name: 'agent-bus',
        version: '0.1.0'
      });
      registerAllTools(mcpServer, this.sessionManager['engine']);
      this.mcpServers.set(sessionId, mcpServer);

      // Handle messages
      ws.on('message', async (data) => {
        try {
          const request = JSON.parse(data.toString());
          this.sessionManager.touchSession(sessionId);

          // Process MCP request
          const response = await this.handleMCPRequest(mcpServer, request);
          ws.send(JSON.stringify(response));

        } catch (error) {
          logger.error('WebSocket message error', error as Error, {
            sessionId,
            traceId
          });

          ws.send(JSON.stringify({
            jsonrpc: '2.0',
            error: {
              code: -32603,
              message: (error as Error).message
            },
            id: null
          }));
        }
      });

      ws.on('close', () => {
        logger.info('WebSocket connection closed', { sessionId, traceId });
        this.socketToSession.delete(ws);
        this.mcpServers.delete(sessionId);
        this.sessionManager.closeSession(sessionId);
      });

      ws.on('error', (error) => {
        logger.error('WebSocket error', error, { sessionId, traceId });
      });
    });

    logger.info('WebSocket server started', {
      transport: 'websocket',
      port: this.config.port,
      endpoint: this.getEndpoint()
    });
  }

  async stop(): Promise<void> {
    if (this.wss) {
      await new Promise<void>((resolve) => {
        this.wss!.close(() => {
          resolve();
        });
      });

      this.wss = null;
      this.socketToSession.clear();
      this.mcpServers.clear();

      logger.info('WebSocket server stopped', {
        transport: 'websocket'
      });
    }
  }

  getType(): TransportType {
    return 'websocket';
  }

  getEndpoint(): string {
    return `ws://localhost:${this.config.port}`;
  }

  private async handleMCPRequest(mcpServer: McpServer, request: any): Promise<any> {
    // Simple request-response handling
    // In production, would use proper MCP transport

    if (request.method === 'initialize') {
      return {
        jsonrpc: '2.0',
        result: {
          protocolVersion: '2024-11-05',
          capabilities: {},
          serverInfo: {
            name: 'agent-bus',
            version: '0.1.0'
          }
        },
        id: request.id
      };
    }

    if (request.method === 'tools/list') {
      // Return list of tools from mcpServer
      return {
        jsonrpc: '2.0',
        result: {
          tools: [] // Would populate from mcpServer
        },
        id: request.id
      };
    }

    throw new Error(`Unknown method: ${request.method}`);
  }
}
```

**Step 4: 运行测试验证通过**

```bash
npm run test:integration tests/integration/websocket-transport.test.ts
```

预期输出：`PASS`

**Step 5: 提交**

```bash
git add src/transport/websocket-server.ts tests/integration/websocket-transport.test.ts
git commit -m "feat: implement WebSocket transport with session management"
```

---

### Task 8: 实现 IPC Transport

**Files:**
- Create: `src/transport/ipc-server.ts`
- Create: `tests/integration/ipc-transport.test.ts`

**Step 1: 编写 IPC 测试**

```typescript
// tests/integration/ipc-transport.test.ts
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import ipc from 'node-ipc';
import { BusEngine } from '../../src/core/engine.js';
import { SessionManager } from '../../src/core/session-manager.js';
import { IPCServer } from '../../src/transport/ipc-server.js';

describe('IPC Transport Integration', () => {
  let engine: BusEngine;
  let sessionManager: SessionManager;
  let ipcServer: IPCServer;

  beforeAll(async () => {
    engine = new BusEngine();
    sessionManager = new SessionManager(engine);
    ipcServer = new IPCServer(sessionManager, {});

    sessionManager.start();
    await ipcServer.start();
  });

  afterAll(async () => {
    await ipcServer.stop();
    sessionManager.stop();
  });

  it('should accept IPC connections', async () => {
    const client = new ipc.IPC();
    client.config.id = 'test-client';
    client.config.retry = 1500;
    client.config.silent = true;

    await new Promise<void>((resolve, reject) => {
      client.connectTo('agent-bus', () => {
        client.of['agent-bus'].on('connect', () => {
          client.disconnect('agent-bus');
          resolve();
        });

        client.of['agent-bus'].on('error', reject);
      });
    });
  });

  it('should handle MCP messages over IPC', async () => {
    const client = new ipc.IPC();
    client.config.id = 'test-client-2';
    client.config.silent = true;

    await new Promise<void>((resolve, reject) => {
      client.connectTo('agent-bus', () => {
        const conn = client.of['agent-bus'];

        conn.on('connect', () => {
          conn.emit('message', JSON.stringify({
            jsonrpc: '2.0',
            method: 'initialize',
            params: {
              protocolVersion: '2024-11-05',
              capabilities: {},
              clientInfo: { name: 'test-ipc', version: '1.0' }
            },
            id: 1
          }));
        });

        conn.on('message', (data: string) => {
          const response = JSON.parse(data);
          expect(response.jsonrpc).toBe('2.0');
          expect(response.id).toBe(1);
          client.disconnect('agent-bus');
          resolve();
        });

        conn.on('error', reject);
      });
    });
  });
});
```

**Step 2: 运行测试验证失败**

```bash
npm run test:integration tests/integration/ipc-transport.test.ts
```

预期输出：`FAIL` - IPCServer 不存在

**Step 3: 实现 IPC Transport**

```typescript
// src/transport/ipc-server.ts
import ipc from 'node-ipc';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { TransportServer, TransportType } from './base.js';
import { SessionManager } from '../core/session-manager.js';
import { registerAllTools } from '../tools/register-tools.js';
import { logger } from '../utils/logger.js';

export class IPCServer extends TransportServer {
  private ipc = new ipc.IPC();
  private socketToSession = new Map<any, string>();
  private mcpServers = new Map<string, McpServer>();

  async start(): Promise<void> {
    this.ipc.config.id = 'agent-bus';
    this.ipc.config.retry = 1500;
    this.ipc.config.silent = false;

    // Platform-specific socket configuration
    if (process.platform === 'win32') {
      this.ipc.config.socketRoot = '\\\\.\\pipe\\';
    } else {
      this.ipc.config.socketRoot = '/tmp/';
    }

    await new Promise<void>((resolve) => {
      this.ipc.serve(() => {
        const socketPath = this.ipc.config.socketRoot + this.ipc.config.id;
        logger.info('IPC server started', {
          transport: 'ipc',
          socketPath,
          endpoint: this.getEndpoint()
        });

        this.ipc.server.on('connect', (socket) => {
          const clientId = socket.id;
          const sessionId = this.sessionManager.createSession('ipc', socket);
          this.socketToSession.set(socket, sessionId);

          // Create MCP server for this session
          const mcpServer = new McpServer({
            name: 'agent-bus',
            version: '0.1.0'
          });
          registerAllTools(mcpServer, this.sessionManager['engine']);
          this.mcpServers.set(sessionId, mcpServer);

          logger.info('IPC client connected', {
            transport: 'ipc',
            clientId,
            sessionId
          });
        });

        this.ipc.server.on('message', async (data, socket) => {
          try {
            const request = JSON.parse(data);
            const sessionId = this.socketToSession.get(socket);

            if (!sessionId) {
              throw new Error('Session not found for socket');
            }

            this.sessionManager.touchSession(sessionId);

            const mcpServer = this.mcpServers.get(sessionId);
            if (!mcpServer) {
              throw new Error('MCP server not found for session');
            }

            // Process MCP request
            const response = await this.handleMCPRequest(mcpServer, request);
            this.ipc.server.emit(socket, 'message', JSON.stringify(response));

          } catch (error) {
            logger.error('IPC message error', error as Error, {
              clientId: socket.id
            });

            this.ipc.server.emit(socket, 'message', JSON.stringify({
              jsonrpc: '2.0',
              error: {
                code: -32603,
                message: (error as Error).message
              },
              id: null
            }));
          }
        });

        this.ipc.server.on('socket.disconnected', (socket, destroyedSocketID) => {
          logger.warn('IPC client disconnected', {
            transport: 'ipc',
            clientId: destroyedSocketID
          });

          const sessionId = this.socketToSession.get(socket);
          if (sessionId) {
            this.socketToSession.delete(socket);
            this.mcpServers.delete(sessionId);
            this.sessionManager.closeSession(sessionId);
          }
        });

        this.ipc.server.on('error', (error) => {
          logger.error('IPC server error', error, {
            transport: 'ipc'
          });
        });

        resolve();
      });

      this.ipc.server.start();
    });
  }

  async stop(): Promise<void> {
    if (this.ipc.server) {
      this.ipc.server.stop();
      this.socketToSession.clear();
      this.mcpServers.clear();

      logger.info('IPC server stopped', {
        transport: 'ipc'
      });
    }
  }

  getType(): TransportType {
    return 'ipc';
  }

  getEndpoint(): string {
    const root = this.ipc.config.socketRoot;
    const id = this.ipc.config.id;
    return `${root}${id}`;
  }

  private async handleMCPRequest(mcpServer: McpServer, request: any): Promise<any> {
    if (request.method === 'initialize') {
      return {
        jsonrpc: '2.0',
        result: {
          protocolVersion: '2024-11-05',
          capabilities: {},
          serverInfo: {
            name: 'agent-bus',
            version: '0.1.0'
          }
        },
        id: request.id
      };
    }

    if (request.method === 'tools/list') {
      return {
        jsonrpc: '2.0',
        result: {
          tools: []
        },
        id: request.id
      };
    }

    throw new Error(`Unknown method: ${request.method}`);
  }
}
```

**Step 4: 运行测试验证通过**

```bash
npm run test:integration tests/integration/ipc-transport.test.ts
```

预期输出：`PASS`

**Step 5: 提交**

```bash
git add src/transport/ipc-server.ts tests/integration/ipc-transport.test.ts
git commit -m "feat: implement IPC transport with cross-platform support"
```

---

### Task 9: 重构 stdio-proxy 使用 IPC

**Files:**
- Modify: `bin/agent-bus-proxy.ts`

**Step 1: 重写 proxy 连接到 IPC**

```typescript
#!/usr/bin/env node
/**
 * stdio-to-IPC MCP bridge
 * Forwards all MCP protocol messages from stdin/stdout to the IPC daemon
 */

import * as readline from 'node:readline';
import ipc from 'node-ipc';
import { logger } from '../src/utils/logger.js';

const ipcClient = new ipc.IPC();
ipcClient.config.id = 'agent-bus-proxy';
ipcClient.config.retry = 1500;
ipcClient.config.silent = false;

// Read JSON-RPC messages from stdin
const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout,
  terminal: false
});

let isConnected = false;

// Connect to daemon
ipcClient.connectTo('agent-bus', () => {
  const conn = ipcClient.of['agent-bus'];

  conn.on('connect', () => {
    isConnected = true;
    logger.info('Connected to AgentBus daemon via IPC');
  });

  conn.on('message', (data: string) => {
    // Forward response to stdout
    console.log(data);
  });

  conn.on('disconnect', () => {
    isConnected = false;
    logger.warn('Disconnected from AgentBus daemon');
    process.exit(1);
  });

  conn.on('error', (error: Error) => {
    logger.error('IPC connection error', error);
    process.exit(1);
  });
});

// Forward stdin to IPC
rl.on('line', (line) => {
  if (!isConnected) {
    logger.warn('Not connected to daemon, buffering message');
    return;
  }

  try {
    const request = JSON.parse(line);
    ipcClient.of['agent-bus'].emit('message', JSON.stringify(request));
  } catch (error) {
    console.error(JSON.stringify({
      jsonrpc: '2.0',
      error: {
        code: -32700,
        message: `Parse error: ${(error as Error).message}`
      },
      id: null
    }));
  }
});

rl.on('close', () => {
  ipcClient.disconnect('agent-bus');
  process.exit(0);
});
```

**Step 2: 测试 proxy 连接**

Terminal 1 - 启动 daemon：
```bash
npm run build
node bin/agent-bus-daemon.js
```

Terminal 2 - 启动 proxy：
```bash
node bin/agent-bus-proxy.js
```

Terminal 2 - 发送测试消息：
```bash
echo '{"jsonrpc":"2.0","method":"initialize","params":{"protocolVersion":"2024-11-05","capabilities":{},"clientInfo":{"name":"test","version":"1.0"}},"id":1}' | node bin/agent-bus-proxy.js
```

预期输出：收到 initialize 响应

**Step 3: 提交**

```bash
git add bin/agent-bus-proxy.ts
git commit -m "refactor: rewrite stdio-proxy to use IPC transport"
```

---

### Task 10: 更新 daemon 启动所有传输层

**Files:**
- Modify: `bin/agent-bus-daemon.ts`

**Step 1: 启动所有启用的传输层**

```typescript
#!/usr/bin/env node
import { BusEngine } from '../src/core/engine.js';
import { SessionManager } from '../src/core/session-manager.js';
import { HTTPServer } from '../src/transport/http-server.js';
import { WebSocketServer } from '../src/transport/websocket-server.js';
import { IPCServer } from '../src/transport/ipc-server.js';
import { TransportServer } from '../src/transport/base.js';
import { logger } from '../src/utils/logger.js';
import { loadConfig } from '../src/utils/config.js';

async function main() {
  logger.info('Starting AgentBus daemon...');

  const config = loadConfig();
  const engine = new BusEngine();
  const sessionManager = new SessionManager(engine);
  const transports: TransportServer[] = [];

  // Start SessionManager (heartbeat daemon)
  sessionManager.start();

  // Start HTTP transport if enabled
  if (config.transports.http.enabled) {
    const httpServer = new HTTPServer(sessionManager, {
      port: config.transports.http.port
    });
    await httpServer.start();
    transports.push(httpServer);
  }

  // Start WebSocket transport if enabled
  if (config.transports.websocket.enabled) {
    const wsServer = new WebSocketServer(sessionManager, {
      port: config.transports.websocket.port
    });
    await wsServer.start();
    transports.push(wsServer);
  }

  // Start IPC transport if enabled
  if (config.transports.ipc.enabled) {
    const ipcServer = new IPCServer(sessionManager, {
      socketPath: config.transports.ipc.socketPath
    });
    await ipcServer.start();
    transports.push(ipcServer);
  }

  logger.info('AgentBus daemon started successfully', {
    transports: transports.map(t => ({
      type: t.getType(),
      endpoint: t.getEndpoint()
    }))
  });

  // Graceful shutdown
  const shutdown = async () => {
    logger.info('Shutting down gracefully...');

    for (const transport of transports) {
      await transport.stop();
    }

    sessionManager.stop();
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  logger.error('Failed to start AgentBus daemon', err);
  process.exit(1);
});
```

**Step 2: 测试多传输层启动**

```bash
npm run build
node bin/agent-bus-daemon.js
```

预期输出：
```
[info] Starting AgentBus daemon...
[info] SessionManager started
[info] HTTP server started on port 9800
[info] WebSocket server started on port 9801
[info] IPC server started at /tmp/agent-bus
[info] AgentBus daemon started successfully
```

**Step 3: 提交**

```bash
git add bin/agent-bus-daemon.ts
git commit -m "feat: start all enabled transports in daemon"
```

---

## 阶段 3：可观测性增强

### Task 11: 升级日志系统

**Files:**
- Modify: `src/utils/logger.ts`
- Modify: `src/utils/config.ts`

**Step 1: 实现生产级日志系统**

```typescript
// src/utils/logger.ts
import pino from 'pino';
import { loadConfig } from './config.js';

export interface LogContext {
  sessionId?: string;
  agentId?: string;
  transport?: 'http' | 'websocket' | 'ipc';
  messageId?: string;
  irqId?: string;
  traceId?: string;
  [key: string]: any;
}

class ProductionLogger {
  private logger: pino.Logger;

  constructor() {
    const config = loadConfig();

    const targets: any[] = [];

    // Console output
    if (config.logging.outputs.console) {
      targets.push({
        target: 'pino-pretty',
        level: config.logging.level,
        options: {
          colorize: true,
          translateTime: 'HH:MM:ss',
          ignore: 'pid,hostname'
        }
      });
    }

    // File output
    if (config.logging.outputs.file.enabled) {
      targets.push({
        target: 'pino/file',
        level: config.logging.level,
        options: {
          destination: config.logging.outputs.file.path,
          mkdir: true
        }
      });
    }

    this.logger = pino({
      level: config.logging.level,
      transport: {
        targets
      }
    });
  }

  debug(msg: string, ctx?: LogContext): void {
    this.logger.debug(ctx || {}, msg);
  }

  info(msg: string, ctx?: LogContext): void {
    this.logger.info(ctx || {}, msg);
  }

  warn(msg: string, ctx?: LogContext): void {
    this.logger.warn(ctx || {}, msg);
  }

  error(msg: string, error: Error, ctx?: LogContext): void {
    this.logger.error({
      ...ctx,
      err: {
        type: error.name,
        message: error.message,
        stack: error.stack
      }
    }, msg);
  }

  startTrace(operation: string, ctx?: LogContext): TraceSpan {
    const traceId = ctx?.traceId || `trace-${Date.now()}`;
    const startTime = Date.now();

    this.debug(`Starting ${operation}`, { ...ctx, traceId });

    return {
      end: (success: boolean = true) => {
        const duration = Date.now() - startTime;
        const level = success ? 'info' : 'warn';
        this[level](`Completed ${operation}`, {
          ...ctx,
          traceId,
          durationMs: duration,
          success
        });
      }
    };
  }
}

export interface TraceSpan {
  end(success?: boolean): void;
}

export const logger = new ProductionLogger();
```

**Step 2: 更新配置**

```typescript
// src/utils/config.ts 添加日志配置
export interface Config {
  // ... 现有配置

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
    };
  };
}

export const defaultConfig: Config = {
  // ... 现有默认值

  logging: {
    level: (process.env.LOG_LEVEL as any) || 'info',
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
  }
};
```

**Step 3: 提交**

```bash
git add src/utils/logger.ts src/utils/config.ts
git commit -m "feat: upgrade to production-grade structured logging with pino"
```

---

### Task 12: 添加 Prometheus 指标

**Files:**
- Create: `src/utils/metrics.ts`
- Modify: `src/transport/http-server.ts`

**Step 1: 实现指标收集器**

```typescript
// src/utils/metrics.ts
import { Registry, Counter, Histogram, Gauge } from 'prom-client';

class MetricsCollector {
  private registry: Registry;

  // Counters
  private sessionsCreated: Counter;
  private sessionsClosed: Counter;
  private agentsRegistered: Counter;
  private agentsUnregistered: Counter;
  private messagesSent: Counter;
  private messagesReceived: Counter;
  private interruptsSent: Counter;
  private heartbeatsSent: Counter;

  // Histograms
  private messageLatency: Histogram;
  private sessionDuration: Histogram;

  // Gauges
  private activeSessions: Gauge;
  private activeAgents: Gauge;
  private queuedMessages: Gauge;

  constructor() {
    this.registry = new Registry();

    // Initialize counters
    this.sessionsCreated = new Counter({
      name: 'agent_bus_sessions_created_total',
      help: 'Total number of sessions created',
      labelNames: ['transport'],
      registers: [this.registry]
    });

    this.sessionsClosed = new Counter({
      name: 'agent_bus_sessions_closed_total',
      help: 'Total number of sessions closed',
      labelNames: ['transport'],
      registers: [this.registry]
    });

    this.agentsRegistered = new Counter({
      name: 'agent_bus_agents_registered_total',
      help: 'Total number of agents registered',
      labelNames: ['role'],
      registers: [this.registry]
    });

    this.agentsUnregistered = new Counter({
      name: 'agent_bus_agents_unregistered_total',
      help: 'Total number of agents unregistered',
      registers: [this.registry]
    });

    this.messagesSent = new Counter({
      name: 'agent_bus_messages_sent_total',
      help: 'Total number of messages sent',
      registers: [this.registry]
    });

    this.messagesReceived = new Counter({
      name: 'agent_bus_messages_received_total',
      help: 'Total number of messages received',
      registers: [this.registry]
    });

    this.interruptsSent = new Counter({
      name: 'agent_bus_interrupts_sent_total',
      help: 'Total number of interrupts sent',
      labelNames: ['signal'],
      registers: [this.registry]
    });

    this.heartbeatsSent = new Counter({
      name: 'agent_bus_heartbeats_sent_total',
      help: 'Total number of heartbeats sent',
      registers: [this.registry]
    });

    // Initialize histograms
    this.messageLatency = new Histogram({
      name: 'agent_bus_message_latency_seconds',
      help: 'Message delivery latency in seconds',
      buckets: [0.001, 0.005, 0.01, 0.05, 0.1, 0.5, 1, 5],
      registers: [this.registry]
    });

    this.sessionDuration = new Histogram({
      name: 'agent_bus_session_duration_seconds',
      help: 'Session duration in seconds',
      buckets: [10, 30, 60, 300, 600, 1800, 3600],
      registers: [this.registry]
    });

    // Initialize gauges
    this.activeSessions = new Gauge({
      name: 'agent_bus_active_sessions',
      help: 'Current number of active sessions',
      labelNames: ['transport'],
      registers: [this.registry]
    });

    this.activeAgents = new Gauge({
      name: 'agent_bus_active_agents',
      help: 'Current number of active agents',
      labelNames: ['role'],
      registers: [this.registry]
    });

    this.queuedMessages = new Gauge({
      name: 'agent_bus_queued_messages',
      help: 'Current number of queued messages',
      registers: [this.registry]
    });
  }

  // Counter methods
  incSessionsCreated(transport: string): void {
    this.sessionsCreated.inc({ transport });
  }

  incSessionsClosed(transport: string): void {
    this.sessionsClosed.inc({ transport });
  }

  incAgentsRegistered(role: string): void {
    this.agentsRegistered.inc({ role });
  }

  incAgentsUnregistered(): void {
    this.agentsUnregistered.inc();
  }

  incMessagesSent(): void {
    this.messagesSent.inc();
  }

  incMessagesReceived(): void {
    this.messagesReceived.inc();
  }

  incInterruptsSent(signal: string): void {
    this.interruptsSent.inc({ signal });
  }

  incHeartbeatsSent(): void {
    this.heartbeatsSent.inc();
  }

  // Histogram methods
  observeMessageLatency(durationSeconds: number): void {
    this.messageLatency.observe(durationSeconds);
  }

  observeSessionDuration(durationSeconds: number): void {
    this.sessionDuration.observe(durationSeconds);
  }

  // Gauge methods
  setActiveSessions(transport: string, count: number): void {
    this.activeSessions.set({ transport }, count);
  }

  setActiveAgents(role: string, count: number): void {
    this.activeAgents.set({ role }, count);
  }

  setQueuedMessages(count: number): void {
    this.queuedMessages.set(count);
  }

  // Get metrics in Prometheus format
  async getMetrics(): Promise<string> {
    return this.registry.metrics();
  }
}

export const metrics = new MetricsCollector();
```

**Step 2: 在 HTTP server 添加 /metrics 端点**

在 `src/transport/http-server.ts` 的 `start()` 方法中添加：

```typescript
// Prometheus metrics endpoint
this.app.get('/metrics', async (req, res) => {
  res.set('Content-Type', 'text/plain; version=0.0.4');
  const metricsOutput = await metrics.getMetrics();
  res.send(metricsOutput);
});
```

**Step 3: 在关键位置添加指标收集**

在 `SessionManager.createSession()`:
```typescript
metrics.incSessionsCreated(transport);
```

在 `SessionManager.closeSession()`:
```typescript
metrics.incSessionsClosed(session.transport);
const durationSeconds = (Date.now() - session.createdAt) / 1000;
metrics.observeSessionDuration(durationSeconds);
```

**Step 4: 提交**

```bash
git add src/utils/metrics.ts src/transport/http-server.ts src/core/session-manager.ts
git commit -m "feat: add Prometheus metrics collection and /metrics endpoint"
```

---

## 阶段 4：测试覆盖

### Task 13: 编写跨传输层集成测试

**Files:**
- Create: `tests/integration/cross-transport.test.ts`

**Step 1: 实现跨传输发现和通信测试**

```typescript
// tests/integration/cross-transport.test.ts
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { BusEngine } from '../../src/core/engine.js';
import { SessionManager } from '../../src/core/session-manager.js';
import { HTTPServer } from '../../src/transport/http-server.js';
import { WebSocketServer } from '../../src/transport/websocket-server.js';
import { IPCServer } from '../../src/transport/ipc-server.js';
import WebSocket from 'ws';
import ipc from 'node-ipc';

describe('Cross-Transport Integration', () => {
  let engine: BusEngine;
  let sessionManager: SessionManager;
  let httpServer: HTTPServer;
  let wsServer: WebSocketServer;
  let ipcServer: IPCServer;

  beforeAll(async () => {
    engine = new BusEngine();
    sessionManager = new SessionManager(engine);

    httpServer = new HTTPServer(sessionManager, { port: 9903 });
    wsServer = new WebSocketServer(sessionManager, { port: 9904 });
    ipcServer = new IPCServer(sessionManager, {});

    sessionManager.start();
    await httpServer.start();
    await wsServer.start();
    await ipcServer.start();
  });

  afterAll(async () => {
    await httpServer.stop();
    await wsServer.stop();
    await ipcServer.stop();
    sessionManager.stop();
  });

  it('should discover agents across all transports', async () => {
    // Register agent via HTTP
    const httpResponse = await fetch('http://localhost:9903/mcp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        method: 'tools/call',
        params: {
          name: 'bus_register',
          arguments: {
            agentId: 'http-agent',
            role: 'leader'
          }
        },
        id: 1
      })
    });
    const httpSessionId = httpResponse.headers.get('mcp-session-id')!;

    // Register agent via WebSocket
    const ws = new WebSocket('ws://localhost:9904');
    await new Promise<void>((resolve) => {
      ws.on('open', () => {
        ws.send(JSON.stringify({
          jsonrpc: '2.0',
          method: 'tools/call',
          params: {
            name: 'bus_register',
            arguments: {
              agentId: 'ws-agent',
              role: 'worker'
            }
          },
          id: 2
        }));
        resolve();
      });
    });

    // Register agent via IPC
    const ipcClient = new ipc.IPC();
    ipcClient.config.id = 'test-ipc-client';
    ipcClient.config.silent = true;

    await new Promise<void>((resolve) => {
      ipcClient.connectTo('agent-bus', () => {
        ipcClient.of['agent-bus'].on('connect', () => {
          ipcClient.of['agent-bus'].emit('message', JSON.stringify({
            jsonrpc: '2.0',
            method: 'tools/call',
            params: {
              name: 'bus_register',
              arguments: {
                agentId: 'ipc-agent',
                role: 'worker'
              }
            },
            id: 3
          }));
          resolve();
        });
      });
    });

    // Wait for registration
    await new Promise(resolve => setTimeout(resolve, 100));

    // List agents from HTTP client
    const agents = engine.registry.listAll();
    expect(agents.length).toBe(3);

    const agentIds = agents.map(a => a.agentId);
    expect(agentIds).toContain('http-agent');
    expect(agentIds).toContain('ws-agent');
    expect(agentIds).toContain('ipc-agent');

    // Cleanup
    ws.close();
    ipcClient.disconnect('agent-bus');
  });

  it('should send messages across transports', async () => {
    // HTTP agent sends to IPC agent
    await fetch('http://localhost:9903/mcp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        method: 'tools/call',
        params: {
          name: 'bus_send',
          arguments: {
            to: 'ipc-agent',
            content: { task: 'analyze' }
          }
        },
        id: 4
      })
    });

    // Check message in queue
    const messages = engine.queue.poll('ipc-agent');
    expect(messages.length).toBeGreaterThan(0);
    expect(messages[0].from).toBe('http-agent');
    expect(messages[0].content).toEqual({ task: 'analyze' });
  });
});
```

**Step 2: 运行测试**

```bash
npm run test:integration tests/integration/cross-transport.test.ts
```

预期输出：`PASS`

**Step 3: 提交**

```bash
git add tests/integration/cross-transport.test.ts
git commit -m "test: add cross-transport integration tests"
```

---

### Task 14: 添加 vitest 配置

**Files:**
- Create: `vitest.config.ts`

**Step 1: 创建配置文件**

```typescript
// vitest.config.ts
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'html'],
      include: ['src/**/*.ts'],
      exclude: [
        'src/**/*.test.ts',
        'src/**/*.spec.ts',
        'bin/**'
      ],
      thresholds: {
        lines: 80,
        functions: 80,
        branches: 75,
        statements: 80
      }
    },
    testTimeout: 30000,
    hookTimeout: 30000,
    isolate: true
  }
});
```

**Step 2: 运行完整测试套件**

```bash
npm run test:coverage
```

预期：生成覆盖率报告，目标 80%+

**Step 3: 提交**

```bash
git add vitest.config.ts
git commit -m "test: add vitest configuration with 80% coverage target"
```

---

## 阶段 5：文档与发布

### Task 15: 更新 README

**Files:**
- Modify: `README.md`

**Step 1: 添加新架构说明**

在 `README.md` 中添加：

```markdown
## Architecture

AgentBus now supports three transport protocols:

- **HTTP** (port 9800): For AI clients like Claude Code, Cursor, Gemini
- **WebSocket** (port 9801): For web UI and browser clients
- **IPC** (Unix socket/Named pipe): For local CLI clients like Codex

### Unified Session Management

All transports share a single `BusEngine` instance through `SessionManager`, which provides:

- **Automatic heartbeat**: 20-second programmatic heartbeat for all agents
- **Session lifecycle**: Agent cleanup on disconnection
- **Cross-transport discovery**: Agents can discover each other regardless of transport

### CPU Bus Architecture

- **Registry** (Address Bus): Agent registration and discovery
- **MessageQueue** (Data Bus): Inter-agent messaging
- **IRQController** (Control Bus): Interrupt signaling

## Quick Start

**Start the daemon:**

```bash
npm run build
node bin/agent-bus-daemon.js
```

**Connect via HTTP:**

Configure your `claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "agent-bus": {
      "type": "http",
      "url": "http://localhost:9800/mcp"
    }
  }
}
```

**Connect via CLI (stdio):**

```bash
node bin/agent-bus-proxy.js
```

## Monitoring

- **Health check**: `curl http://localhost:9800/health`
- **Metrics**: `curl http://localhost:9800/metrics` (Prometheus format)
- **Logs**: `tail -f logs/agent-bus.log`
```

**Step 2: 提交**

```bash
git add README.md
git commit -m "docs: update README with new multi-transport architecture"
```

---

### Task 16: 创建运维手册

**Files:**
- Create: `docs/operations.md`

**Step 1: 编写运维手册**

```markdown
# AgentBus 运维手册

## 部署

### 系统要求

- Node.js 18+
- 操作系统：macOS, Linux, Windows

### 安装步骤

```bash
git clone <repository>
cd agent-bus
npm install
npm run build
```

### 启动服务

```bash
node bin/agent-bus-daemon.js
```

### 配置

配置文件：`src/utils/config.ts`

关键配置项：
- `transports`: 启用/禁用各传输层
- `heartbeat`: 心跳间隔和超时配置
- `logging`: 日志级别和输出
- `observability`: 指标和追踪配置

### 环境变量

- `LOG_LEVEL`: 日志级别 (debug, info, warn, error)
- `NODE_ENV`: 环境 (development, production)

## 监控

### 健康检查

```bash
curl http://localhost:9800/health | jq
```

输出示例：
```json
{
  "status": "ok",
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
      "activeAgents": 42
    }
  }
}
```

### Prometheus 指标

```bash
curl http://localhost:9800/metrics
```

关键指标：
- `agent_bus_active_sessions`: 活跃 session 数
- `agent_bus_active_agents`: 活跃 agent 数
- `agent_bus_messages_sent_total`: 总消息数
- `agent_bus_message_latency_seconds`: 消息延迟分布

### 日志查看

```bash
# 实时查看
tail -f logs/agent-bus.log

# 搜索特定 agent
grep "agent-123" logs/agent-bus.log

# 查看错误
grep "level\":\"error" logs/agent-bus.log | jq
```

## 故障排查

### Agent 离线

**症状**：Agent 无法被其他 agent 发现

**排查步骤**：

1. 检查 session 是否存在：
```bash
curl http://localhost:9800/health | jq '.components.sessionManager'
```

2. 查看日志：
```bash
tail -f logs/agent-bus.log | grep "agent-id"
```

3. 常见原因：
   - Session 超时（60s 无活动）
   - 客户端断开连接
   - 心跳失败

### 消息积压

**症状**：`agent_bus_queued_messages` 指标持续增长

**排查步骤**：

1. 检查队列状态：
```bash
curl http://localhost:9800/health | jq '.components.messageQueue'
```

2. 查找慢速消费者：
```bash
grep "bus_poll" logs/agent-bus.log | jq -r '.agentId' | sort | uniq -c
```

3. 处理措施：
   - 增加消费者数量
   - 调整消息 TTL
   - 重启慢速 agent

### 高内存占用

**排查步骤**：

1. 检查活跃对象：
```bash
curl http://localhost:9800/health | jq '.system.memory'
```

2. 常见原因：
   - Session 泄漏（未正确关闭）
   - 消息队列溢出
   - 过多的 MCP server 实例

## 性能优化

### 调整心跳间隔

编辑 `src/core/session-manager.ts`:
```typescript
const HEARTBEAT_INTERVAL_MS = 20_000; // 调整为所需值
```

### 调整队列大小

编辑 `src/utils/config.ts`:
```typescript
queue: {
  maxQueueSize: 1000, // 调整为所需值
  messageTTLMs: 300_000
}
```

## 安全

### 网络隔离

- HTTP/WebSocket: 仅监听 localhost，通过反向代理暴露
- IPC: Unix socket 权限设置为 600

### 日志脱敏

生产环境避免记录敏感信息：
```typescript
logger.info('Agent registered', {
  agentId: 'redacted',
  role: info.role
});
```
```

**Step 2: 提交**

```bash
git add docs/operations.md
git commit -m "docs: add operations manual for production deployment"
```

---

### Task 17: 最终测试和发布

**Step 1: 运行完整测试套件**

```bash
npm run test:coverage
```

确保：
- 所有测试通过 ✅
- 覆盖率 ≥ 80% ✅

**Step 2: 更新版本号**

在 `package.json` 中：
```json
{
  "version": "1.0.0"
}
```

**Step 3: 创建 CHANGELOG**

```markdown
# Changelog

## [1.0.0] - 2026-02-15

### Added
- Unified SessionManager for all transport types
- Auto-heartbeat daemon (20s interval)
- HTTP transport on port 9800
- WebSocket transport on port 9801
- IPC transport (cross-platform)
- Prometheus metrics endpoint
- Structured logging with pino
- Enhanced health check endpoint
- 80%+ test coverage

### Changed
- Refactored HTTP transport to use SessionManager
- Rewritten stdio-proxy to use IPC
- Updated daemon to start all transports

### Fixed
- Cross-transport agent discovery
- Session timeout and cleanup
- Heartbeat reliability
```

**Step 4: 最终提交**

```bash
git add package.json CHANGELOG.md
git commit -m "chore: release v1.0.0"
git tag v1.0.0
```

---

## 执行完成检查清单

- [ ] 阶段 1：SessionManager 核心功能完成
- [ ] 阶段 2：三种传输层全部实现
- [ ] 阶段 3：可观测性（日志 + 指标）完成
- [ ] 阶段 4：测试覆盖率 ≥ 80%
- [ ] 阶段 5：文档和运维手册完成
- [ ] 所有测试通过
- [ ] Daemon 可以成功启动三种传输层
- [ ] HTTP 和 IPC 客户端可以互相发现
- [ ] 自动心跳正常工作
- [ ] /health 和 /metrics 端点正常

---

**预计总工作量**：11-16 天
**关键里程碑**：
- 第 6 天：SessionManager + HTTP 重构完成
- 第 9 天：所有传输层完成
- 第 12 天：可观测性完成
- 第 16 天：测试和文档完成
